'use client';
import { useSyncExternalStore } from 'react';
import { logout, me } from '@/api/sdk.gen';
import type { UserOut } from '@/api/types.gen';
import { forgetSaved, loadSaved } from './saved';

/** Who is signed in. The real sign-in is a cookie that scripts cannot read; this only remembers to ask the API. */
const HINT = 'ponolir-signed-in';
type Session = UserOut | null | undefined; // undefined = not known yet
let session: Session;
let asked = false;
const listeners = new Set<() => void>();

function hint(value?: boolean): boolean {
  try {
    if (value === true) localStorage.setItem(HINT, '1');
    if (value === false) localStorage.removeItem(HINT);
    return localStorage.getItem(HINT) === '1';
  } catch {
    return true;
  }
}

function set(next: Session) {
  session = next;
  listeners.forEach((tell) => tell());
}

/** Loads the wishlist first, so it is complete once we show who is signed in. */
export async function signedIn(user: UserOut) {
  asked = true;
  hint(true);
  await loadSaved().catch(() => undefined);
  set(user);
}

async function load() {
  asked = true;
  if (!hint()) return set(null);
  const { data } = await me();
  if (data) await signedIn(data);
  else {
    hint(false);
    set(null);
  }
}

export function useSession(): Session {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      if (!asked) void load();
      return () => void listeners.delete(tell);
    },
    () => session,
    () => undefined,
  );
}

export async function signOut(): Promise<boolean> {
  const { error } = await logout();
  if (error) return false;
  hint(false);
  forgetSaved();
  set(null);
  return true;
}
