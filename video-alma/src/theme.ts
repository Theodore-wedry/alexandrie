import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';

// Light theme of the site, copied from src/style.css ([data-theme=light]) and src/features.css (--hl-*).
export const C = {
  bg: '#f3f3ef',
  surface: '#ffffff',
  raised: '#eaece7',
  border: '#dcddd8',
  text: '#121413',
  muted: '#5d635f',
  accent: '#1f7a47', // --accent (light): ALMA actif, chaînes de code
  button: '#121413',
  buttonText: '#ffffff',
  dot: '#2ec560', // the green dot measured in public/assets/alexandrie-wordmark.png — the film's signature
};

export const HL = {
  keyword: '#6d3fc0',
  string: '#1f7a47',
  number: '#b45309',
  title: '#0b5cad',
  built: '#9a5b00',
  attr: '#0f6b8f',
  comment: '#8a8f8b',
  meta: '#5d635f',
};

export const FONT = {
  ui: 'Geist, Arial, sans-serif',
  mono: "'Geist Mono', monospace",
  brand: 'Manrope, Geist, sans-serif', // the "Alexandrie." of the landing (.lp-hero-word)
};

// Same files as the site (@fontsource), served locally.
for (const [family, file, weight] of [
  ['Geist', 'geist-latin-400-normal', '400'],
  ['Geist', 'geist-latin-500-normal', '500'],
  ['Geist', 'geist-latin-600-normal', '600'],
  ['Geist Mono', 'geist-mono-latin-400-normal', '400'],
  ['Manrope', 'manrope-latin-600-normal', '600'],
] as const) {
  loadFont({family, url: staticFile(`fonts/${file}.woff2`), weight});
}
