import Anthropic from '@anthropic-ai/sdk';
import type {LlmClient} from './api.ts';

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
      });
      return {
        text:(async function*(){
          for await(const event of stream)if(event.type==='content_block_delta'&&event.delta.type==='text_delta')yield event.delta.text;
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
