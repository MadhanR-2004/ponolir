'use client';
import { useCallback, useEffect, useState } from 'react';
import { errorsFrom } from '@/lib/forms';

type Answer<T> = Promise<{ data?: T; error?: unknown }>;

/** Loads something for a screen. `key` changes when it must be loaded again, for example a page number. */
export function useLoad<T>(load: () => Answer<T>, key = '') {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(
      ({ data, error }) => {
        if (!current) return;
        if (error !== undefined) setState({ error: Object.values(errorsFrom(error))[0] });
        else setState({ data });
      },
      () => current && setState({ error: errorsFrom(undefined)[''] }),
    );
    return () => void (current = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is new on every render; `key` says when it matters
  }, [key, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { ...state, reload };
}

/** Shows visitors the change at once. If it fails they still see it within a minute, so nothing is reported. */
export const refreshShop = () => fetch('/api/refresh', { method: 'POST' }).catch(() => undefined);

/** Runs one button's action, and returns the message to show when it did not work. */
export async function act(call: Promise<{ error?: unknown }>): Promise<string> {
  try {
    const { error } = await call;
    if (error !== undefined) return Object.values(errorsFrom(error))[0] ?? 'That did not work';
    void refreshShop();
    return '';
  } catch {
    return errorsFrom(undefined)[''] ?? '';
  }
}
