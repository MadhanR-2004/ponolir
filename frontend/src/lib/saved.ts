'use client';
import { useSyncExternalStore } from 'react';
import { save, unsave, wishlist } from '@/api/sdk.gen';

/** The ids in the wishlist of whoever is signed in. Visitors have no wishlist: it is always empty for them. */
const NONE: string[] = [];
const listeners = new Set<() => void>();
let ids = NONE;

function set(next: string[]) {
  ids = next;
  listeners.forEach((tell) => tell());
}

export function useSaved(): string[] {
  return useSyncExternalStore(
    (tell) => (listeners.add(tell), () => void listeners.delete(tell)),
    () => ids,
    () => NONE,
  );
}

export type SaveResult = 'done' | 'signIn' | 'failed';

const put = (id: string, wanted: boolean) => set(wanted ? [id, ...ids] : ids.filter((x) => x !== id));
let last: Promise<unknown> = Promise.resolve();

/** Shows the change at once, and takes it back if it could not be saved. */
export async function setSaved(id: string, wanted: boolean): Promise<SaveResult> {
  if (ids.includes(id) === wanted) return 'done';
  put(id, wanted);
  // One request at a time, so quick clicks reach the API in the order they were made.
  const sent = last.then(() => send(id, wanted)).catch((): SaveResult => 'failed');
  last = sent;
  const result = await sent;
  if (result !== 'done' && ids.includes(id) === wanted) put(id, !wanted);
  return result;
}

async function send(id: string, wanted: boolean): Promise<SaveResult> {
  if (!wanted) {
    const { error, response } = await unsave({ path: { product_id: id } });
    return error === undefined ? 'done' : response?.status === 401 ? 'signIn' : 'failed';
  }
  const { data, response } = await save({ body: { ids: [id] } });
  if (!data) return response?.status === 401 ? 'signIn' : 'failed';
  return data.some((p) => p.id === id) ? 'done' : 'failed'; // a full wishlist does not take more
}

/** Call after sign-in, and when a page opens for someone who is signed in. */
export async function loadSaved(): Promise<void> {
  const { data } = await wishlist();
  if (data) set(data.map((p) => p.id));
}

export function forgetSaved(): void {
  set(NONE);
}
