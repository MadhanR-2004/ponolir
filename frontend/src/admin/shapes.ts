/** The frame a photo gets in the shop. */
export interface Shape {
  /** Width divided by height */
  ratio: number;
  /** How many pixels wide the photo should be to look sharp there */
  sharp: number;
  /** The part, of the width and of the height, that is visible on every screen */
  safe?: [number, number];
  note?: string;
  /** The admin may choose another shape than this one. */
  free?: true;
}

const MOVES = 'Keep the piece inside the lines. The photo moves a little while people scroll, so its edges are not always visible.';
const PHONES = 'Keep the piece inside the lines. That part is visible on every screen; phones show less of the sides.';

export const SHAPES = {
  piece: { ratio: 4 / 5, sharp: 600, free: true },
  worn: { ratio: 2.8, sharp: 1400, safe: [0.33, 0.6], note: PHONES },
  hero: { ratio: 16 / 9, sharp: 1400, safe: [0.28, 0.8], note: PHONES },
  band: { ratio: 2.8, sharp: 1400, safe: [0.3, 0.6], note: PHONES },
  square: { ratio: 1, sharp: 160 },
  category: { ratio: 4 / 5, sharp: 600, safe: [0.8, 0.8], note: MOVES },
  collection: { ratio: 1.18, sharp: 800, safe: [0.8, 0.8], note: MOVES },
  story: { ratio: 3 / 4, sharp: 500 },
  occasion: { ratio: 0.82, sharp: 500, safe: [0.8, 0.65], note: MOVES },
} satisfies Record<string, Shape>;

export const USUAL = SHAPES.piece.ratio;
