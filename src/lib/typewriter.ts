/**
 * Lisse un flux de texte : quels que soient les morceaux reçus du réseau,
 * le texte est révélé mot par mot, en accélérant si du retard s’accumule.
 */
export function createTypewriter(onText:(text:string)=>void,interval=34){
  let target='',shown=0,finished=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let resolveDone:(()=>void)|undefined;
  const next=/^\s*\S+\s+/;
  const tick=()=>{
    timer=undefined;
    const backlog=target.slice(shown).split(/\s+/).length;
    let words=Math.max(1,Math.ceil(backlog/10)),advanced=false;
    while(words-->0){
      const m=next.exec(target.slice(shown));
      if(m){shown+=m[0].length;advanced=true}
      else if(finished&&shown<target.length){shown=target.length;advanced=true}
      else break;
    }
    if(advanced)onText(target.slice(0,shown));
    if(shown<target.length&&(advanced||finished))timer=setTimeout(tick,interval);
    else if(finished&&shown>=target.length)resolveDone?.();
  };
  return {
    push(chunk:string){target+=chunk;if(!timer)timer=setTimeout(tick,0)},
    finish(){finished=true;return new Promise<void>(resolve=>{resolveDone=resolve;if(!timer)tick()})},
    /** Fige le texte déjà affiché et libère un éventuel `finish()` en attente. */
    stop(){clearTimeout(timer);timer=undefined;target=target.slice(0,shown);resolveDone?.()},
    get shown(){return target.slice(0,shown)},
  };
}
