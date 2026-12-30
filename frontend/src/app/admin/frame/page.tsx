'use client';
import { useEffect, useState } from 'react';
import type { Told } from '@/admin/Preview';
import { Prose } from '@/components/Prose';
import { Sections } from '@/components/Sections';

/** The inside of a preview. It draws what the admin screen around it sends, and never follows links. */
export default function Frame() {
  const [told, setTold] = useState<Told>({});
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.origin === location.origin && e.source === parent) setTold(e.data as Told);
    };
    addEventListener('message', heard);
    if (parent !== window) parent.postMessage('ready', location.origin);
    return () => removeEventListener('message', heard);
  }, []);

  return (
    <div
      className={told.pick ? 'pick' : undefined}
      onClickCapture={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = (e.target as HTMLElement).closest<HTMLElement>('[data-section]')?.dataset.section;
        if (id && told.pick) parent.postMessage({ pick: id }, location.origin);
      }}
    >
      {told.sections?.map((s) => (
        <div key={s.id} data-section={s.id}>
          <Sections sections={[s]} />
        </div>
      ))}
      {told.page && (
        <>
          <section className="title-band">
            <div className="wrap">
              <h1>{told.page.title || 'Title'}</h1>
            </div>
          </section>
          <div className="prose">
            <Prose text={told.page.body} />
          </div>
        </>
      )}
    </div>
  );
}
