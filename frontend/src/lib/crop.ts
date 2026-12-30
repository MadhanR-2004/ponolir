/** The sums behind "Adjust photo". Everything is a share of the frame or of the photo, so it fits any screen size. */
export interface View {
  /** 1 fills the frame exactly; smaller shows more of the photo, larger comes closer. */
  zoom: number;
  /** The point of the photo that is in the middle of the frame, from 0 to 1. */
  x: number;
  y: number;
}
export const CENTRE: View = { zoom: 1, x: 0.5, y: 0.5 };
export const CLOSEST = 4;
const LONGEST_SIDE = 3000;
/** The shapes the API accepts, as width divided by height. */
export const TALLEST = 0.4;
export const WIDEST = 3;

/** The zoom at which the whole photo is visible. Both numbers are width divided by height. */
export const whole = (photo: number, frame: number) => Math.min(photo / frame, frame / photo);

/** Where the photo lies, with the frame counted as 1 wide and 1 high. */
export function place(view: View, photo: number, frame: number) {
  const width = view.zoom * Math.max(1, photo / frame);
  const height = view.zoom * Math.max(1, frame / photo);
  return { width, height, left: 0.5 - view.x * width, top: 0.5 - view.y * height };
}

/** Keeps the photo from being pulled out of the frame. */
export function settle(view: View, photo: number, frame: number): View {
  const zoom = Math.min(CLOSEST, Math.max(whole(photo, frame), view.zoom));
  const { width, height } = place({ ...view, zoom }, photo, frame);
  const keep = (at: number, size: number) => {
    const half = 0.5 / size;
    return Math.min(Math.max(half, 1 - half), Math.max(Math.min(half, 1 - half), at));
  };
  return { zoom, x: keep(view.x, width), y: keep(view.y, height) };
}

/** The size of the new photo: every pixel of the old one is kept, and none are made up. */
export function pixels(view: View, photoWidth: number, photo: number, frame: number) {
  const width = photoWidth / place(view, photo, frame).width;
  const less = Math.min(1, LONGEST_SIDE / Math.max(width, width / frame));
  return { width: Math.max(1, Math.round(width * less)), height: Math.max(1, Math.round((width * less) / frame)) };
}
