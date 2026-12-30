'use client';
import { useCart } from '@/lib/cart';
import { useSaved } from '@/lib/saved';
import { useSession } from '@/lib/session';

export function SavedCount() {
  const count = useSaved().length;
  return useSession() ? <> ({count})</> : null;
}

export function BagCount() {
  const count = useCart()?.items.reduce((n, x) => n + x.quantity, 0);
  return count ? <> ({count})</> : null;
}
