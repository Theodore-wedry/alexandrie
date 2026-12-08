// The film is timed on the music. Change these constants when the track changes:
// every scene, cut and key animation re-aligns by itself.
export const FPS = 30;
export const BPM = 120;
export const DROP1 = 4; // s — first drop: "ALMA."
export const DROP2 = 15; // s — second drop: the montage
export const MUSIC_FILE = 'music.mp3';
export const MUSIC_START = 0; // s into the audio file where the film starts (to line its drops up with DROP1/DROP2)

export const BEAT = 60 / BPM; // s
export const FRAMES_PER_BEAT = BEAT * FPS;
export const frames = (s: number) => Math.round(s * FPS);

// Scene boundaries, in seconds. Before DROP1 and after DROP2 they are counted in beats;
// the demo stretches to fill whatever lies between the two drops.
const A = DROP1, B = DROP2;
export const SCENES = {
  opening: [0, A - 4 * BEAT],
  openmind: [A - 4 * BEAT, A],
  alma: [A, A + 6 * BEAT],
  demo: [A + 6 * BEAT, B],
  montage: [B, B + 10 * BEAT],
  what: [B + 10 * BEAT, B + 16 * BEAT],
  access: [B + 16 * BEAT, B + 24 * BEAT],
  end: [B + 24 * BEAT, B + 30 * BEAT],
} as const;
export type SceneId = keyof typeof SCENES;
export const DURATION = frames(SCENES.end[1]);
