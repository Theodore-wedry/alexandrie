import type {SVGProps} from 'react';

type Props={size?:number}&SVGProps<SVGSVGElement>;
const base=(size:number)=>({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,'aria-hidden':true});

/** Mémoire : des livres sur une étagère, la bibliothèque d’Alexandrie. */
export function MemoryIcon({size=18,...p}:Props){
  return <svg {...base(size)} {...p}>
    <path d="M3.5 20.5h17"/>
    <rect x="5" y="4.5" width="3.4" height="16" rx="1"/>
    <rect x="9.9" y="7" width="3.4" height="13.5" rx="1"/>
    <path d="M6.7 8h0M11.6 10.5h0"/>
    <path d="m15.4 8.6 3-.8 3 12.1-3 .7z"/>
  </svg>;
}

/** Skills : des blocs de compétences, dont un qui s’ajoute. */
export function SkillsIcon({size=18,...p}:Props){
  return <svg {...base(size)} {...p}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2"/>
    <rect x="3.5" y="13.5" width="7" height="7" rx="2"/>
    <rect x="13.5" y="13.5" width="7" height="7" rx="2"/>
    <rect x="14.6" y="3.1" width="5.8" height="5.8" rx="1.6" transform="rotate(45 17.5 6)"/>
  </svg>;
}

/** Plugins : une prise, la connexion à tes outils. */
export function PluginsIcon({size=18,...p}:Props){
  return <svg {...base(size)} {...p}>
    <path d="M9 3v4.2M15 3v4.2"/>
    <path d="M6.5 7.2h11v3.3a5.5 5.5 0 0 1-11 0z"/>
    <path d="M12 16v2.5a2.5 2.5 0 0 0 2.5 2.5H17"/>
  </svg>;
}

/** Projets : un dossier et ses documents. */
export function ProjectsIcon({size=18,...p}:Props){
  return <svg {...base(size)} {...p}>
    <path d="M3.5 7.2a2 2 0 0 1 2-2h3.9l2 2.1h7.1a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>
    <path d="M3.5 10.4h17"/>
  </svg>;
}
