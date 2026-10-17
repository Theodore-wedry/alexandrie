export type PreviewKind='bars'|'line'|'doc'|'target'|'radar'|'slides'|'funnel'|'mail'|'checklist'|'highlight'|'people'|'code';

/** Aperçu illustré du livrable d’un Skill : une mini-maquette en SVG. */
export function SkillPreview({kind,color}:{kind:PreviewKind,color:string}){
  const card={fill:'var(--bg)',stroke:'color-mix(in srgb,var(--text) 10%,transparent)',strokeWidth:1};
  const line=(x:number,y:number,w:number,o=.16)=><rect x={x} y={y} width={w} height={4} rx={2} fill="var(--text)" opacity={o}/>;
  const accent={fill:color};
  let body;
  switch(kind){
    case 'bars':body=<><rect x="30" y="12" width="100" height="66" rx="8" {...card}/>
      {[18,30,24,40,34,50].map((h,i)=><rect key={i} x={42+i*14} y={68-h} width="9" height={h} rx="2.5" fill={color} opacity={.35+i*.11}/>)}
      {line(40,18,34,.2)}</>;break;
    case 'line':body=<><rect x="30" y="12" width="100" height="66" rx="8" {...card}/>
      <path d="M40 62 L58 52 L74 56 L90 40 L106 44 L120 26 L120 70 L40 70Z" fill={color} opacity=".14"/>
      <path d="M40 62 L58 52 L74 56 L90 40 L106 44 L120 26" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="120" cy="26" r="3.4" {...accent}/>{line(40,18,30,.2)}</>;break;
    case 'doc':body=<><rect x="48" y="8" width="64" height="76" rx="7" {...card}/>
      <rect x="56" y="17" width="30" height="6" rx="3" {...accent}/>{line(56,30,48)}{line(56,38,42)}{line(56,46,46)}
      <rect x="56" y="56" width="20" height="16" rx="3" fill={color} opacity=".2"/><rect x="80" y="56" width="24" height="16" rx="3" fill={color} opacity=".35"/></>;break;
    case 'target':body=<><circle cx="80" cy="45" r="32" {...card}/><circle cx="80" cy="45" r="22" fill={color} opacity=".12"/>
      <circle cx="80" cy="45" r="12" fill={color} opacity=".25"/><circle cx="80" cy="45" r="5" {...accent}/>
      <path d="M80 45 L112 18" stroke={color} strokeWidth="2.2" strokeLinecap="round"/><path d="M108 16 L114 16 L113 22" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></>;break;
    case 'radar':body=<><polygon points="80,12 111,34 99,72 61,72 49,34" {...card}/><polygon points="80,26 98,38 91,62 69,62 62,38" fill="none" stroke="var(--text)" strokeOpacity=".12"/>
      <polygon points="80,18 104,37 88,66 66,60 56,36" fill={color} opacity=".22" stroke={color} strokeWidth="1.8" strokeLinejoin="round"/></>;break;
    case 'slides':body=<><rect x="40" y="22" width="76" height="50" rx="6" {...card} opacity=".6"/><rect x="46" y="16" width="76" height="50" rx="6" {...card}/>
      <rect x="54" y="25" width="34" height="6" rx="3" {...accent}/>{line(54,37,52)}{line(54,45,40)}
      <path d="M96 60 L104 50 L112 54 L118 42" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></>;break;
    case 'funnel':body=<>{[0,1,2,3].map(i=><rect key={i} x={40+i*10} y={14+i*17} width={80-i*20} height="13" rx="6.5" fill={color} opacity={.25+i*.22}/>)}</>;break;
    case 'mail':body=<>{[0,1,2].map(i=><g key={i} transform={`translate(${36+i*14} ${14+i*11})`}><rect width="66" height="40" rx="6" {...card}/><path d="M6 8 L33 24 L60 8" fill="none" stroke={i===2?color:'var(--text)'} strokeOpacity={i===2?1:.2} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></g>)}</>;break;
    case 'checklist':body=<><rect x="44" y="10" width="72" height="72" rx="8" {...card}/>
      {[0,1,2,3].map(i=><g key={i}><rect x="52" y={20+i*14} width="9" height="9" rx="2.5" fill={i<3?color:'none'} stroke={i<3?'none':'var(--text)'} strokeOpacity=".25"/>{line(66,22.5+i*14,i%2?30:40,i<3?.2:.12)}</g>)}</>;break;
    case 'highlight':body=<><rect x="44" y="8" width="72" height="76" rx="7" {...card}/>
      {[0,1,2,3,4,5].map(i=><rect key={i} x="52" y={18+i*10} width={i%3===2?40:56} height="4" rx="2" fill={i===1||i===4?color:'var(--text)'} opacity={i===1||i===4?.75:.16}/>)}</>;break;
    case 'people':body=<>{[0,1,2].map(i=><g key={i} transform={`translate(${34+i*32} 18)`}><rect width="28" height="54" rx="7" {...card}/><circle cx="14" cy="17" r="7" fill={color} opacity={.3+i*.25}/>{line(7,32,14,.18)}{line(5,40,18,.12)}</g>)}</>;break;
    case 'code':body=<><rect x="30" y="12" width="100" height="66" rx="8" {...card}/>
      {[[40,22,26,color],[52,32,40,'var(--text)'],[52,42,30,color],[64,52,34,'var(--text)'],[52,62,22,'var(--text)'],[40,72,14,color]].map(([x,y,w,c],i)=><rect key={i} x={x as number} y={(y as number)-4} width={w as number} height="4" rx="2" fill={c as string} opacity={c===color?.8:.18}/>)}</>;break;
  }
  return <svg className="skill-preview-art" viewBox="0 0 160 90" aria-hidden="true">{body}</svg>;
}
