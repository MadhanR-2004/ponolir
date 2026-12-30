'use client';
import { type KeyboardEvent, type PointerEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Select } from '@/components/Select';
import { CENTRE, CLOSEST, TALLEST, type View, WIDEST, pixels, place, settle, whole } from '@/lib/crop';
import { type Shape, USUAL } from './shapes';
import { Modal } from './ui';
import { type Sent, sendPhoto } from './upload';

/** `aspectRatio` comes only from places where the shape may be chosen; null is the shop's usual one. */
type Made = Sent & { aspectRatio?: number | null };

interface Props {
  photo: Sent;
  shape: Shape;
  done: (made: Made) => void;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.003;
const allowed = (ratio: number) => Math.min(WIDEST, Math.max(TALLEST, ratio));
const CHOICES: { value: string; label: string; ratio?: number }[] = [
  { value: 'usual', label: '4:5, as usual', ratio: USUAL },
  { value: 'whole', label: 'The whole photo, nothing cut' },
  { value: '1:1', label: '1:1, square', ratio: 1 },
  { value: '3:4', label: '3:4', ratio: 3 / 4 },
  { value: '2:3', label: '2:3', ratio: 2 / 3 },
  { value: '9:16', label: '9:16, tall phone photo', ratio: 9 / 16 },
  { value: '4:3', label: '4:3', ratio: 4 / 3 },
  { value: '3:2', label: '3:2', ratio: 3 / 2 },
  { value: '16:9', label: '16:9, wide', ratio: 16 / 9 },
  { value: 'own', label: 'My own size' },
];

/** What each adjusted photo was made from, so adjusting it again starts from the full photo while this page is open. */
const madeFrom = new Map<string, Sent & { view: View }>();

export function AdjustPhoto(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn outline small" onClick={() => setOpen(true)}>
        Adjust photo
      </button>
      {/* Outside the form, so nothing pressed in here can send it. */}
      {open && createPortal(<Adjuster {...p} close={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Adjuster({ photo, shape, done, close }: Props & { close: () => void }) {
  const [from] = useState(() => madeFrom.get(photo.key) ?? { key: photo.key, url: photo.url, view: CENTRE });
  const [image, setImage] = useState<HTMLImageElement>();
  const [frame, setFrame] = useState(shape.ratio);
  const [chosen, setChosen] = useState<string>();
  const [sides, setSides] = useState({ width: '', height: '' });
  const shapeId = useId();
  const [view, setView] = useState(from.view);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    let gone = false;
    let local = '';
    void (async () => {
      try {
        // Read as a file: a photo from another address may be shown, but not redrawn.
        const answer = await fetch(from.url, from.url.startsWith('blob:') ? {} : { cache: 'no-store' });
        if (!answer.ok) throw new Error(answer.statusText);
        const file = await answer.blob();
        if (gone) return;
        local = URL.createObjectURL(file);
        const img = new Image();
        img.src = local;
        await img.decode();
        if (gone) return;
        setImage(img);
      } catch {
        if (!gone) setProblem('This photo could not be opened. Please try again, or upload it again from your computer.');
      }
    })();
    return () => {
      gone = true;
      if (local) URL.revokeObjectURL(local);
    };
  }, [from]);

  const ratio = image ? image.naturalWidth / image.naturalHeight : shape.ratio;
  // Behind a photo that does not fill the frame
  const fill = useMemo(() => image && edgeColour(image, ratio < frame), [image, ratio, frame]);
  const choice =
    chosen ?? CHOICES.find((c) => c.ratio && same(c.ratio, frame))?.value ?? (same(allowed(ratio), frame) ? 'whole' : 'own');
  const least = whole(ratio, frame);
  const now = settle(view, ratio, frame);
  const at = place(now, ratio, frame);

  const change = (to: (v: View) => View) => setView((v) => settle(to(settle(v, ratio, frame)), ratio, frame));
  /** Moves the photo by a share of the frame. */
  const move = (right: number, down: number) =>
    change((v) => {
      const { width, height } = place(v, ratio, frame);
      return { ...v, x: v.x - right / width, y: v.y - down / height };
    });
  const zoom = (times: number) => change((v) => ({ ...v, zoom: v.zoom * times }));

  const wheel = useRef(zoom);
  useEffect(() => void (wheel.current = zoom));
  useEffect(() => {
    const box = stage.current;
    // Added by hand: React's own wheel events cannot stop the window from scrolling.
    const turn = (e: WheelEvent) => {
      e.preventDefault();
      wheel.current(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 500));
    };
    box?.addEventListener('wheel', turn, { passive: false });
    return () => box?.removeEventListener('wheel', turn);
  }, []);

  function drag(e: PointerEvent<HTMLDivElement>) {
    const held = fingers.current;
    const before = held.get(e.pointerId);
    if (!before || busy) return;
    const box = e.currentTarget.getBoundingClientRect();
    const here = { x: e.clientX, y: e.clientY };
    const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
    held.set(e.pointerId, here);
    if (other) {
      const apart = (a: { x: number; y: number }) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
      zoom(apart(here) / apart(before));
    }
    const share = other ? 0.5 : 1;
    move(((here.x - before.x) * share) / box.width, ((here.y - before.y) * share) / box.height);
  }
  const release = (e: PointerEvent) => void fingers.current.delete(e.pointerId);

  function press(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.1 : 0.02;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(-step, 0),
      ArrowRight: () => move(step, 0),
      ArrowUp: () => move(0, -step),
      ArrowDown: () => move(0, step),
      '+': () => zoom(1.05),
      '=': () => zoom(1.05),
      '-': () => zoom(1 / 1.05),
    };
    const run = keys[e.key];
    if (!run || busy || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    run();
  }

  const size = image && pixels(now, image.naturalWidth, ratio, frame);

  async function save() {
    if (!image || !size || !fill) return;
    const aspectRatio = same(frame, USUAL) ? null : Number(frame.toFixed(4));
    const kind = shape.free ? { aspectRatio } : {};
    const untouched = [at.left, at.top, at.width - 1, at.height - 1].every((x) => Math.abs(x) < 0.002);
    if (untouched) {
      done({ key: from.key, url: from.url, ...kind }); // the photo as it was, so no quality is lost
      return close();
    }
    setBusy(true);
    setProblem('');
    try {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, size);
      const pen = canvas.getContext('2d')!;
      pen.fillStyle = fill;
      pen.fillRect(0, 0, size.width, size.height);
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(image, at.left * size.width, at.top * size.height, at.width * size.width, at.height * size.height);
      const file = await new Promise<Blob | null>((ready) => canvas.toBlob(ready, 'image/jpeg', 0.92));
      if (!file) throw new Error('The photo could not be made. Please try again');
      const made = await sendPhoto(new File([file], 'The photo', { type: 'image/jpeg' }));
      madeFrom.set(made.key, { ...from, view: now });
      done({ ...made, ...kind });
      close();
    } catch (e) {
      setProblem(e instanceof Error && !(e instanceof TypeError) ? e.message : 'The photo could not be uploaded. Please try again');
      setBusy(false);
    }
  }

  function reshape(to: number) {
    setFrame(allowed(to));
    setView(CENTRE);
  }
  function choose(value: string) {
    setChosen(value);
    if (value === 'own') setSides({ width: String(Math.round(frame * 100)), height: '100' });
    else reshape(CHOICES.find((c) => c.value === value)?.ratio ?? ratio);
  }
  function measure(next: { width: string; height: string }) {
    setSides(next);
    const to = Number(next.width) / Number(next.height);
    if (to >= TALLEST && to <= WIDEST) reshape(to);
  }
  const typed = Number(sides.width) / Number(sides.height);
  const badSize = chosen === 'own' && !(typed >= TALLEST && typed <= WIDEST);

  const percent = (n: number) => `${n * 100}%`;
  return (
    <Modal title="Adjust photo" close={() => !busy && close()}>
      <div className="adjust">
        <p className="quiet">This is the frame customers see. Drag the photo to move it, then save the form.</p>
        {shape.free && (
          <div className="field">
            <label htmlFor={shapeId}>Shape on the product page</label>
            <Select id={shapeId} value={choice} onChange={choose} options={CHOICES} />
          </div>
        )}
        {shape.free && chosen === 'own' && (
          <div className="own-shape">
            {(['width', 'height'] as const).map((side) => (
              <div key={side} className="field">
                <label htmlFor={shapeId + side}>{side === 'width' ? 'Width' : 'Height'}</label>
                <input
                  id={shapeId + side}
                  inputMode="decimal"
                  value={sides[side]}
                  aria-invalid={badSize}
                  onChange={(e) => measure({ ...sides, [side]: e.target.value })}
                />
              </div>
            ))}
          </div>
        )}
        {badSize && (
          <p className="wrong" role="alert">
            Use two numbers, for example 5 and 7. The photo can be up to 3 times as wide as high, or 2.5 times as high as wide.
          </p>
        )}
        <div
          ref={stage}
          className="stage"
          role="application"
          aria-label="Photo in its frame. Move it with the arrow keys, zoom with plus and minus"
          tabIndex={0}
          style={{ aspectRatio: frame, width: `min(100%, ${frame * (chosen === 'own' ? 28 : shape.free ? 36 : 42)}vh)`, background: fill }}
          onPointerDown={(e) => {
            if (e.button) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            if (fingers.current.size < 2) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          }}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={press}
        >
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image.src}
              alt=""
              draggable={false}
              style={{ left: percent(at.left), top: percent(at.top), width: percent(at.width), height: percent(at.height) }}
            />
          ) : (
            !problem && <span role="status">Loading</span>
          )}
          {image && shape.safe && <span className="safe" style={{ width: percent(shape.safe[0]), height: percent(shape.safe[1]) }} />}
        </div>
        {shape.free && !same(frame, USUAL) && <p className="quiet">In lists every piece keeps the 4:5 frame, so the rows stay even.</p>}
        {shape.note && <p className="quiet">{shape.note}</p>}
        <label className="zoom">
          <span>Zoom</span>
          <input
            type="range"
            min={least}
            max={CLOSEST}
            step="any"
            value={now.zoom}
            disabled={!image || busy}
            aria-valuetext={`${Math.round(now.zoom * 100)}%`}
            onChange={(e) => change((v) => ({ ...v, zoom: Number(e.target.value) }))}
          />
        </label>
        <div className="move">
          <button type="button" className="btn outline" disabled={!image || busy} onClick={() => setView(CENTRE)}>
            Fill the frame
          </button>
          {least < 0.99 && (
            <button type="button" className="btn outline" disabled={!image || busy} onClick={() => setView({ ...CENTRE, zoom: least })}>
              Show whole photo
            </button>
          )}
        </div>
        {size && size.width < shape.sharp && (
          <p className="soft" role="status">
            This part of the photo is small, so it may look blurred in the shop. Zoom out, or use a larger photo.
          </p>
        )}
        {problem && (
          <p className="wrong" role="alert">
            {problem}
          </p>
        )}
      </div>
      <div className="save-bar">
        <button type="button" className="btn" disabled={!image || busy || badSize} onClick={save}>
          {busy ? 'One moment' : 'Use this photo'}
        </button>
        <button type="button" className="btn outline" disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

/** The usual colour along the edges that touch the empty space, so a photo that does not fill the frame still blends in. */
function edgeColour(image: HTMLImageElement, sides: boolean) {
  const n = 24;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, n, n);
  pen.drawImage(image, 0, 0, n, n);
  const { data } = pen.getImageData(0, 0, n, n);
  const sum = [0, 0, 0];
  for (let i = 0; i < n; i++)
    for (const edge of [0, n - 1]) {
      const pixel = 4 * (sides ? i * n + edge : edge * n + i);
      sum.forEach((_, c) => (sum[c]! += data[pixel + c]!));
    }
  return `rgb(${sum.map((x) => Math.round(x / (2 * n))).join(' ')})`;
}
