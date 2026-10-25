import {memo, useRef, useState, type ReactNode} from 'react';
import Markdown, {type Components} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import {Check, Copy} from 'lucide-react';
import 'katex/dist/katex.min.css';

type HastNode={type:string,tagName?:string,value?:string,properties?:Record<string,unknown>,children?:HastNode[],data?:{meta?:string}};

const classes=(node:HastNode)=>{const c=node.properties?.className;return Array.isArray(c)?c.map(String):[]};

/** Enveloppe chaque mot dans un <span class="w"> pour le faire apparaître en fondu pendant le streaming. */
function rehypeWordFade(){
  const walk=(node:HastNode)=>{
    if(!node.children)return;
    if(node.type==='element'&&classes(node).some(c=>c.startsWith('katex')))return;
    const out:HastNode[]=[];
    for(const child of node.children){
      if(child.type!=='text'){walk(child);out.push(child);continue}
      for(const part of (child.value??'').split(/(\s+)/)){
        if(!part)continue;
        out.push(/^\s+$/.test(part)?{type:'text',value:part}:{type:'element',tagName:'span',properties:{className:['w']},children:[{type:'text',value:part}]});
      }
    }
    node.children=out;
  };
  return (tree:HastNode)=>walk(tree);
}

const LANGUAGES:Record<string,string>={js:'JavaScript',javascript:'JavaScript',jsx:'JSX',ts:'TypeScript',typescript:'TypeScript',tsx:'TSX',py:'Python',python:'Python',sql:'SQL',bash:'Bash',sh:'Shell',shell:'Shell',zsh:'Shell',json:'JSON',html:'HTML',xml:'XML',css:'CSS',scss:'SCSS',java:'Java',c:'C',cpp:'C++',csharp:'C#',cs:'C#',go:'Go',rust:'Rust',php:'PHP',ruby:'Ruby',swift:'Swift',kotlin:'Kotlin',yaml:'YAML',yml:'YAML',markdown:'Markdown',md:'Markdown',r:'R',dart:'Dart',plaintext:'Texte'};

/** `file` : nom du fichier donné après le langage (```html index.php). `plain` : mode guidé d’OpenMind, langage brut et pas de bouton Copier. */
function CodeBlock({language,file,plain,children}:{language:string|null,file?:string,plain?:boolean,children:ReactNode}){
  const ref=useRef<HTMLPreElement>(null);
  const [copied,setCopied]=useState(false);
  const copy=async()=>{
    try{await navigator.clipboard.writeText(ref.current?.textContent??'');setCopied(true);setTimeout(()=>setCopied(false),1600)}catch{}
  };
  return <div className="code-container">
    <div className="code-header">
      <span>{plain?language??'code':language?LANGUAGES[language]??language:'Code'}{file&&<span className="code-filename">{file}</span>}</span>
      {!plain&&<button onClick={copy} aria-label="Copier le code">{copied?<Check size={13}/>:<Copy size={13}/>}{copied?'Copié':'Copier'}</button>}
    </div>
    <pre ref={ref}>{children}</pre>
  </div>;
}

const makeComponents=(plain:boolean):Components=>({
  pre({node,children}){
    const code=(node as HastNode|undefined)?.children?.find(c=>c.tagName==='code');
    const lang=code?classes(code).find(c=>c.startsWith('language-'))?.slice(9)??null:null;
    const file=code?.data?.meta?.trim().split(/\s+/)[0];
    return <CodeBlock language={lang} file={file} plain={plain}>{children}</CodeBlock>;
  },
  table({children}){return <div className="table-wrap"><table>{children}</table></div>},
  a({href,children}){return <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>},
});
const components=makeComponents(false);
const plainComponents=makeComponents(true);

const remarkPlugins=[remarkGfm,remarkMath];
const rehypeStatic=[rehypeKatex,[rehypeHighlight,{detect:true}]] as const;
const rehypeStreaming=[...rehypeStatic,rehypeWordFade] as const;

export const MessageMarkdown=memo(function MessageMarkdown({text,streaming=false,plainCode=false}:{text:string,streaming?:boolean,plainCode?:boolean}){
  return <Markdown remarkPlugins={remarkPlugins} rehypePlugins={(streaming?rehypeStreaming:rehypeStatic) as never} components={plainCode?plainComponents:components}>{text}</Markdown>;
});
