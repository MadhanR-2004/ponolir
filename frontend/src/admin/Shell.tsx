'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef } from 'react';
import { signOut, useSession } from '@/lib/session';

const MENU: [string, [string, string][]][] = [
  ['Sales', [['Orders', '/admin/orders']]],
  [
    'Jewellery',
    [
      ['Products', '/admin/products'],
      ['Categories', '/admin/categories'],
      ['Collections', '/admin/collections'],
    ],
  ],
  [
    'Website',
    [
      ['Homepage', '/admin/homepage'],
      ['Pages', '/admin/pages'],
      ['Settings', '/admin/settings'],
    ],
  ],
  [
    'Customers',
    [
      ['Messages', '/admin/enquiries'],
      ['Newsletter', '/admin/newsletter'],
      ['People', '/admin/people'],
    ],
  ],
];

/** Decides only what is shown. The API itself refuses everyone who is not an admin. */
export function Shell({ children }: { children: ReactNode }) {
  const user = useSession();
  const path = usePathname();
  const router = useRouter();
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => drawer.current?.close(), [path]);
  useEffect(() => {
    if (user === null) router.replace(`/sign-in?next=${path}`);
  }, [user, router, path]);

  if (!user) return <p className="narrow">Loading</p>;
  if (user.role !== 'admin')
    return (
      <div className="narrow">
        <h1>For admins only</h1>
        <p className="about">You are signed in as a customer.</p>
        <Link href="/" className="btn">
          Go to the shop
        </Link>
      </div>
    );
  if (path === '/admin/frame') return children;
  const links = (
    <>
      {MENU.map(([group, items]) => (
        <ul key={group} aria-label={group}>
          <li className="label" aria-hidden="true">
            {group}
          </li>
          {items.map(([name, url]) => (
            <li key={url}>
              <Link href={url} aria-current={path.startsWith(url) ? 'page' : undefined}>
                {name}
              </Link>
            </li>
          ))}
        </ul>
      ))}
      <ul>
        <li>
          <Link href="/">See the shop</Link>
        </li>
        <li>
          <button className="link-button" onClick={() => void signOut()}>
            Sign out
          </button>
        </li>
      </ul>
    </>
  );
  return (
    <div className="admin">
      <nav className="admin-nav admin-links on-dark" aria-label="Admin">
        <Link href="/admin" className="logo">
          Ponolir
        </Link>
        {links}
      </nav>
      {/* on a phone: a bar with a button that opens the same links */}
      <header className="admin-bar on-dark">
        <button className="bars" aria-label="Menu" onClick={() => drawer.current?.showModal()}>
          <svg width="22" height="14" viewBox="0 0 22 14" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <path d="M0 1h22M0 7h22M0 13h22" />
          </svg>
        </button>
        <Link href="/admin" className="logo">
          Ponolir
        </Link>
      </header>
      <dialog
        ref={drawer}
        className="admin-drawer admin-links on-dark"
        aria-label="Admin menu"
        onClick={(e) => (e.target === e.currentTarget || (e.target as Element).closest('a')) && e.currentTarget.close()}
      >
        <button className="close" aria-label="Close" onClick={() => drawer.current?.close()}>
          ×
        </button>
        {links}
      </dialog>
      <main className="admin-main">{children}</main>
    </div>
  );
}
