'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { Button } from '@/api/types.gen';
import { useSession } from '@/lib/session';
import { BagCount, SavedCount } from './SavedCount';

export function Header({ menu, name }: { menu: Button[]; name: string }) {
  const links = [{ label: 'Home', url: '/' }, ...menu];
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const user = useSession();
  const account = user ? 'Account' : 'Sign in';
  const accountUrl = user === null ? '/sign-in' : '/account';
  const current = (url: string) => (path === url || (url !== '/' && path.startsWith(`${url}/`)) ? 'page' : undefined);

  useEffect(() => drawer.current?.close(), [path]);

  return (
    <header className="header">
      <nav aria-label="Main">
        {links.map((m) => (
          <Link key={m.url} href={m.url} aria-current={current(m.url)}>
            {m.label}
          </Link>
        ))}
      </nav>
      <button className="menu-button" aria-label="Menu" onClick={() => drawer.current?.showModal()}>
        <svg width="22" height="14" viewBox="0 0 22 14" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <path d="M0 1h22M0 7h22M0 13h22" />
        </svg>
      </button>
      <Link href="/" className="logo">
        {name}
      </Link>
      <div className="tools">
        <Link href="/search" className="not-tiny">
          Search
        </Link>
        <Link href="/wishlist" className="wide-only">
          Wishlist
          <SavedCount />
        </Link>
        {path === '/' && (
          <Link href="/book-a-call" className="widest-only">
            Book a call
          </Link>
        )}
        <Link href={accountUrl}>{account}</Link>
        <Link href="/bag">
          Bag
          <BagCount />
        </Link>
      </div>

      <dialog
        ref={drawer}
        className="drawer"
        aria-label="Menu"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <button className="close" aria-label="Close" onClick={() => drawer.current?.close()}>
          ×
        </button>
        <ul>
          {links.map((m) => (
            <li key={m.url}>
              <Link href={m.url}>{m.label}</Link>
            </li>
          ))}
        </ul>
        <ul className="small" style={{ marginTop: 20 }}>
          <li>
            <Link href="/search">Search</Link>
          </li>
          <li>
            <Link href="/wishlist">
              Wishlist
              <SavedCount />
            </Link>
          </li>
          <li>
            <Link href={accountUrl}>{account}</Link>
          </li>
          {user && (
            <li>
              <Link href="/account/orders">Your orders</Link>
            </li>
          )}
          <li>
            <Link href="/book-a-call">Book a call</Link>
          </li>
          {user?.role === 'admin' && (
            <li>
              <Link href="/admin">Admin</Link>
            </li>
          )}
        </ul>
      </dialog>
    </header>
  );
}
