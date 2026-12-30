'use client';
import { useEffect, useRef, useState } from 'react';
import type { HomepageResponse } from '@/api/types.gen';

/** What the frame is asked to draw. */
export interface Told {
  sections?: HomepageResponse;
  page?: { title: string; body: string };
  /** Sections can be clicked to edit them. */
  pick?: boolean;
}
const WIDTHS = { Computer: 1280, Phone: 390 };
type Screen = keyof typeof WIDTHS;

interface Props {
  told: Told | undefined;
  /** Shown instead of the picture when there is nothing to draw. */
  empty?: string;
  onPick?: (id: string) => void;
}

/** The real shop, drawn small in a frame of its own, so it looks the same as it will for visitors. */
export function Preview({ told, empty, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [screen, setScreen] = useState<Screen>('Computer');
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(0);
  const pick = useRef(onPick);
  useEffect(() => void (pick.current = onPick));

  useEffect(() => {
    const seen = new ResizeObserver(([e]) => e && setRoom({ width: e.contentRect.width, height: e.contentRect.height }));
    seen.observe(box.current!);
    const heard = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data === 'ready') setReady((n) => n + 1);
      else if (typeof e.data?.pick === 'string') pick.current?.(e.data.pick);
    };
    addEventListener('message', heard);
    return () => {
      seen.disconnect();
      removeEventListener('message', heard);
    };
  }, []);

  useEffect(() => {
    if (ready && told) frame.current?.contentWindow?.postMessage({ ...told, pick: !!pick.current }, location.origin);
  }, [ready, told]);

  const scale = Math.min(1, room.width / WIDTHS[screen]);
  return (
    <aside className="preview" aria-label="Preview">
      <div className="preview-head">
        <span className="quiet">Preview</span>
        <div className="move">
          {(Object.keys(WIDTHS) as Screen[]).map((s) => (
            <button
              key={s}
              type="button"
              className={`btn small ${s === screen ? '' : 'outline'}`}
              aria-pressed={s === screen}
              onClick={() => setScreen(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="preview-box">
        <iframe
          ref={frame}
          src="/admin/frame"
          title="Preview of the shop"
          style={{
            width: WIDTHS[screen],
            height: scale ? room.height / scale : 0,
            left: Math.max(0, (room.width - WIDTHS[screen] * scale) / 2),
            transform: `scale(${scale})`,
          }}
        />
        {empty && (
          <p role="status" className="preview-empty">
            {empty}
          </p>
        )}
      </div>
    </aside>
  );
}
