'use client';
import { useSaved } from '@/lib/saved';
import { useSession } from '@/lib/session';

export function SavedCount() {
  const count = useSaved().length;
  return useSession() ? <> ({count})</> : null;
}
