'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { logout, me } from '@/api/sdk.gen';
import type { UserOut } from '@/api/types.gen';
import { joinCart, leaveCart, loadCart } from './cart';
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

/** Loads the wishlist and the bag first, so they are complete once we show who is signed in. */
export async function signedIn(user: UserOut) {
  asked = true;
  hint(true);
  await Promise.all([loadSaved().catch(() => undefined), joinCart().catch(() => undefined)]);
  set(user);
}

async function load() {
  asked = true;
  if (!hint()) {
    void loadCart();
    return set(null);
  }
  const { data, response } = await me();
  if (data) await signedIn(data);
  else {
    // Only the API's own "no" ends it. A lost connection or a page closed too early must not sign anyone out.
    if (response?.status === 401) hint(false);
    void loadCart();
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
  leaveCart();
  set(null);
  return true;
}

/** For pages that need an account: visitors go to the sign-in page, and come back to `next` afterwards. */
export function useSignedIn(next: string): Session {
  const user = useSession();
  const router = useRouter();
  useEffect(() => {
    if (user === null) router.replace(`/sign-in?next=${next}`);
  }, [user, router, next]);
  return user;
}
