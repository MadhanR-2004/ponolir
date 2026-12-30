'use client';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Confirm } from './ui';

/** An address in the admin, or what else leaving means, such as closing a window. */
type Way = string | (() => void);

/** Asks before unsaved changes are lost, whichever way the admin leaves. Gives back the question to draw,
 *  and a function that goes somewhere, asking first when it must. */
export function useLeaving(changed: boolean): { question: ReactNode; leave: (to: Way) => void } {
  const [going, setGoing] = useState<{ to: Way }>(); // where to, once the changes may be lost
  const [sure, setSure] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!changed || sure) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    // Links inside the admin do not leave the page for the browser, so they are asked about here.
    const ask = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      if (!link || link.target || link.origin !== location.origin || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      link.closest<HTMLDialogElement>('.admin-drawer')?.close(); // the menu on a phone would cover the page
      setGoing({ to: link.pathname + link.search });
    };
    addEventListener('beforeunload', warn);
    document.addEventListener('click', ask, true);
    return () => {
      removeEventListener('beforeunload', warn);
      document.removeEventListener('click', ask, true);
    };
  }, [changed, sure]);

  const go = (to: Way) => (typeof to === 'string' ? router.push(to) : to());
  return {
    leave: (to) => (changed ? setGoing({ to }) : go(to)),
    question: going && (
      <Confirm
        title="Discard your changes?"
        yes="Discard"
        no="Keep editing"
        close={() => setGoing(undefined)}
        run={async () => {
          setSure(true);
          go(going.to);
          return '';
        }}
      >
        What you changed here is not saved yet, and will be lost.
      </Confirm>
    ),
  };
}
