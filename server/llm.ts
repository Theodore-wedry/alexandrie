import Anthropic from '@anthropic-ai/sdk';
import type {LlmClient} from './api.ts';
import {QUESTION_TOOL, questionBlock} from './questions.ts';

/** Client Claude réel (SDK officiel), partagé par le serveur Vite et la fonction Vercel. */
export function sdkClient(apiKey:string):LlmClient{
  const client=new Anthropic({apiKey});
  return {
    stream(p){
      const stream=client.beta.messages.stream({
        model:p.model,max_tokens:p.maxTokens,
        output_config:{effort:p.effort},
        system:p.system,
        messages:p.messages,
        // Repli de sécurité : si un filtre refuse, l’API relance la demande sur le modèle adapté.
        ...(p.fallbacks?{betas:['server-side-fallback-2026-07-01'],fallbacks:'default' as const}:{}),
        ...(p.cache?{cache_control:{type:'ephemeral' as const}}:{}),
        ...(p.tools?{tools:p.tools.defs as typeof QUESTION_TOOL[]}:p.questions?{tools:[QUESTION_TOOL]}:{}),
      });
      const toBlock=p.tools?.block??((_name:string,raw:string)=>questionBlock(raw));
      return {
        text:(async function*(){
          // Appel d’outil (question à choix, action d’Herzig) : son entrée JSON arrive par morceaux, puis elle est transmise d’un bloc.
          const tools=new Map<number,{name:string,json:string}>();
          for await(const event of stream){
            if(event.type==='content_block_start'&&event.content_block.type==='tool_use')tools.set(event.index,{name:event.content_block.name,json:''});
            else if(event.type==='content_block_delta'&&event.delta.type==='text_delta')yield event.delta.text;
            else if(event.type==='content_block_delta'&&event.delta.type==='input_json_delta'&&tools.has(event.index))tools.get(event.index)!.json+=event.delta.partial_json;
            else if(event.type==='content_block_stop'&&tools.has(event.index)){const t=tools.get(event.index)!;tools.delete(event.index);const block=toBlock(t.name,t.json);if(block)yield block}
          }
        })(),
        async final(){
          const m=await stream.finalMessage();
          return {model:m.model,stopReason:m.stop_reason,usage:m.usage};
        },
        abort:()=>stream.abort(),
      };
    },
    async checkModel(id){await client.models.retrieve(id);return true},
  };
}
