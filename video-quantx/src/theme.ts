import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';

/** Une seule couleur d'accent, le vert néon du film, avec du blanc. */
export const G = '#00E676';
export const GR = '0, 230, 118'; // pour rgba()
export const C = {bg: '#000000', card: 'rgba(22, 22, 24, 0.78)', line: 'rgba(255, 255, 255, 0.09)', text: '#F4F4F5', muted: '#A1A1AA', dim: '#5f5f66'};
export const FONT = {ui: 'Geist, Arial, sans-serif', mono: "'Geist Mono', monospace"};

for (const [family, file, weight] of [
  ['Geist', 'geist-latin-400-normal', '400'],
  ['Geist', 'geist-latin-500-normal', '500'],
  ['Geist', 'geist-latin-600-normal', '600'],
  ['Geist Mono', 'geist-mono-latin-400-normal', '400'],
] as const) loadFont({family, url: staticFile(`fonts/${file}.woff2`), weight});
