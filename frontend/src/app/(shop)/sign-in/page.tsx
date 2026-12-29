import type { Metadata } from 'next';
import { SignIn } from '@/components/SignIn';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  // Only our own pages: a link must not send people to another website after sign-in.
  const safe = typeof next === 'string' && /^\/(?![/\\])[\w\-/]*$/.test(next) ? next : undefined;
  return (
    <div className="narrow">
      <h1>
        Sign <em>in</em>
      </h1>
      <SignIn next={safe} />
    </div>
  );
}
