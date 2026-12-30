'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type CSSProperties, useState } from 'react';
import { subscribe } from '@/api/sdk.gen';
import type { SettingsOut } from '@/api/types.gen';
import { zNewsletterIn } from '@/api/zod.gen';
import { check, errorsFrom } from '@/lib/forms';

/** The full footer on the homepage, and one line on the other pages, as in the design. */
export function Footer({ settings: s, year }: { settings: SettingsOut; year: number }) {
  const columns = s.footerMenu.filter((c) => c.heading);
  const last = s.footerMenu.filter((c) => !c.heading).flatMap((c) => c.links);
  if (usePathname() !== '/') {
    const links = [...columns.filter((c) => c.heading !== 'Shop').flatMap((c) => c.links), ...last];
    return (
      <footer className="footer compact on-dark">
        <div className="wrap">
          <Link href="/" className="logo">
            {s.storeName}
          </Link>
          <ul>
            {[...new Map(links.map((l) => [l.url, l])).values()].map((l) => (
              <li key={l.url}>
                <Link href={l.url}>{l.label}</Link>
              </li>
            ))}
          </ul>
          <div>
            © {year} {s.storeName}
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer className="footer on-dark">
      <div className="wrap">
        <div className="columns" style={{ '--columns': columns.length } as CSSProperties}>
          <div>
            <div className="logo">{s.storeName}</div>
            <p className="tagline">{s.tagline}</p>
          </div>
          {columns.map((c) => (
            <div key={c.heading}>
              <div className="label">{c.heading}</div>
              <ul>
                {c.links.map((l) => (
                  <li key={l.url + l.label}>
                    <Link href={l.url}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <Letters text={s.newsletterText} />
        </div>
        <div className="last">
          <div>
            © {year} {s.companyName}
          </div>
          <ul>
            {last.map((l) => (
              <li key={l.url + l.label}>
                <Link href={l.url}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}

function Letters({ text }: { text: string | null }) {
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <div className="label">Letters</div>
      <p>{text}</p>
      <form
        className="join"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const { data, errors } = check(zNewsletterIn, Object.fromEntries(new FormData(form)));
          if (errors) return setAnswer(errors.email ?? '');
          setBusy(true);
          const { error } = await subscribe({ body: data });
          setBusy(false);
          setAnswer(error ? (Object.values(errorsFrom(error))[0] ?? '') : 'Thank you. You are on the list.');
          if (!error) form.reset();
        }}
      >
        <input name="email" type="email" autoComplete="email" placeholder="Email address *" aria-label="Email address" aria-required />
        <button disabled={busy}>Join</button>
      </form>
      <p className="answer" role="status">
        {answer}
      </p>
    </div>
  );
}
