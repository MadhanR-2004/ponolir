'use client';
import { useSyncExternalStore } from 'react';
import { addToCart, changeCart, quoteCart, removeFromCart, showCart } from '@/api/sdk.gen';
import type { CartLine, CartLineIn, CartOut } from '@/api/types.gen';
import { zCartIn } from '@/api/zod.gen';
import { errorsFrom } from './forms';

/** The shopping bag. For someone signed in the API keeps it. A visitor's bag is kept in this browser, without prices:
 *  those always come from the API. At sign-in the visitor's bag moves into the account. */
const KEY = 'ponolir-bag';
const EMPTY: CartOut = { items: [], subtotalPaise: 0, shippingPaise: 0, shippingFromPaise: 0, totalPaise: 0, addressId: null, ready: false };
const listeners = new Set<() => void>();
let cart: CartOut | undefined; // undefined = not known yet
let mine = false; // the bag of an account, not of a visitor

function show(next: CartOut | undefined) {
  cart = next;
  listeners.forEach((tell) => tell());
}

export function useCart(): CartOut | undefined {
  return useSyncExternalStore(
    (tell) => (listeners.add(tell), () => void listeners.delete(tell)),
    () => cart,
    () => undefined,
  );
}

function read(): CartLineIn[] {
  try {
    return zCartIn.safeParse({ items: JSON.parse(localStorage.getItem(KEY) ?? '[]') }).data?.items ?? [];
  } catch {
    return [];
  }
}

function write(items: CartLineIn[]) {
  try {
    if (items.length) localStorage.setItem(KEY, JSON.stringify(items));
    else localStorage.removeItem(KEY);
  } catch {
    // private browsing: the bag lasts until the page is closed
  }
}

const isSame = (a: CartLineIn | CartLine, b: CartLineIn | CartLine) =>
  a.productId === b.productId && (a.size ?? null) === (b.size ?? null);
const plain = (x: CartLine): CartLineIn => ({ productId: x.productId, size: x.size, quantity: x.quantity });

type Answer = Promise<{ data?: CartOut; error?: unknown }>;

/** Shows the new bag, or answers with what went wrong. */
async function take(call: Answer): Promise<string> {
  try {
    const { data, error } = await call;
    if (!data) return Object.values(errorsFrom(error))[0] ?? '';
    if (!mine) write(data.items.map(plain)); // pieces that no longer exist are gone from the answer
    show(data);
    return '';
  } catch {
    return errorsFrom(undefined)[''] ?? '';
  }
}

/** With an address of the account, the shipping is exact. */
export async function loadCart(addressId?: string): Promise<string> {
  if (mine) return take(showCart({ query: { addressId } }));
  const items = read();
  if (items.length) return take(quoteCart({ body: { items } }));
  show(EMPTY);
  return '';
}

/** Call when someone is signed in. */
export async function joinCart(): Promise<void> {
  mine = true;
  const items = read();
  if (items.length) {
    const { response } = await addToCart({ body: { items } });
    // Refused means sold out in the meantime. Only when the API could not be reached is the bag kept for later.
    if (response && response.status < 500) write([]);
  }
  await loadCart();
}

export function leaveCart(): void {
  mine = false;
  show(EMPTY);
}

/** Answers with an empty text, or with the reason it could not be added. */
export async function addPiece(item: CartLineIn): Promise<string> {
  if (mine) return take(addToCart({ body: { items: [item] } }));
  const now = read();
  const had = now.find((x) => isSame(x, item))?.quantity ?? 0;
  const next = { ...item, quantity: Math.min(had + (item.quantity ?? 1), 10) };
  const { data, error } = await quoteCart({ body: { items: [...now.filter((x) => !isSame(x, item)), next] } });
  if (!data) return Object.values(errorsFrom(error))[0] ?? '';
  const line = data.items.find((x) => isSame(x, item));
  if (!line || line.problem) return line?.problem ?? 'No longer in the shop';
  write(data.items.map(plain));
  show(data);
  return '';
}

export const setQuantity = (line: CartLine, quantity: number): Promise<string> =>
  line.id
    ? take(changeCart({ path: { id: line.id }, body: { quantity } }))
    : take(quoteCart({ body: { items: read().map((x) => (isSame(x, line) ? { ...x, quantity } : x)) } }));

export async function removePiece(line: CartLine): Promise<string> {
  if (line.id) return take(removeFromCart({ path: { id: line.id } }));
  write(read().filter((x) => !isSame(x, line)));
  return loadCart();
}
