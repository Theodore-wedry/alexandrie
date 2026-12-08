import {useLayoutEffect, useRef} from 'react';
import type {CSSProperties} from 'react';
import {useVideoConfig} from 'remotion';
import {VERT} from './vertical';

export type Draw = (ctx: CanvasRenderingContext2D, W: number, H: number) => void;
/** Un canvas redessiné à chaque image ; bloom = copie floutée ajoutée par-dessus (lueur volumétrique). */
export const Canvas = ({draw, bloom = 0, bloomPx = 18, style}: {draw: Draw; bloom?: number; bloomPx?: number; style?: CSSProperties}) => {
  const cfg = useVideoConfig();
  // Le film est toujours dessiné en 1920×1080 ; la version verticale le recadre ensuite.
  const W = VERT.on ? 1920 : cfg.width, H = VERT.on ? 1080 : cfg.height;
  const ref = useRef<HTMLCanvasElement>(null), glow = useRef<HTMLCanvasElement>(null);
  const dpr = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1);
  useLayoutEffect(() => {
    const c = ref.current!, ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save(); draw(ctx, W, H); ctx.restore();
    if (bloom && glow.current) {
      const g = glow.current.getContext('2d')!;
      g.clearRect(0, 0, glow.current.width, glow.current.height);
      g.drawImage(c, 0, 0, glow.current.width, glow.current.height);
    }
  });
  const fill: CSSProperties = {position: 'absolute', inset: 0, width: '100%', height: '100%'};
  return (
    <div style={{...fill, ...style}}>
      <canvas ref={ref} width={W * dpr} height={H * dpr} style={fill} />
      {bloom > 0 && <canvas ref={glow} width={W / 4} height={H / 4} style={{...fill, filter: `blur(${bloomPx}px)`, opacity: bloom, mixBlendMode: 'screen'}} />}
    </div>
  );
};

/** Trait lumineux en trois passes (halo large, cœur, filament blanc). */
export const glowLine = (ctx: CanvasRenderingContext2D, pts: {x: number; y: number}[], w: number, a: number, rgb: string) => {
  if (pts.length < 2) return;
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(${rgb}, ${0.07 * a})`; ctx.lineWidth = w * 7; ctx.stroke();
  ctx.strokeStyle = `rgba(${rgb}, ${0.35 * a})`; ctx.lineWidth = w * 2.4; ctx.stroke();
  ctx.strokeStyle = `rgba(225, 255, 238, ${0.95 * a})`; ctx.lineWidth = w * 0.8; ctx.stroke();
};
