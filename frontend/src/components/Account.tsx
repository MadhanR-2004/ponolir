'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { addresses, editMe, myOrders, sendCode, setContact, wishlist } from '@/api/sdk.gen';
import type { AddressOut, PageOrderRow, ProductCard as ProductCardData, UserOut } from '@/api/types.gen';
import { zCodeLogin, zCodeRequest, zProfilePatch } from '@/api/zod.gen';
import { signOut, signedIn, useSignedIn } from '@/lib/session';
import { useSaved } from '@/lib/saved';
import { useForm } from '@/lib/useForm';
import { AddressLines } from './AddressForm';
import { Field } from './Field';
import { OrderCard } from './Orders';
import { ProductCard } from './ProductCard';

/** What the page shows besides the person. Undefined while it is loading, null when it could not be loaded. */
interface Overview {
  orders?: PageOrderRow | null;
  places?: AddressOut[] | null;
  saved?: ProductCardData[] | null;
}

export function Account() {
  const user = useSignedIn('/account');
  const [failed, setFailed] = useState(false);
  const [{ orders, places, saved }, setOverview] = useState<Overview>({});
  const wished = useSaved();
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    const add = (part: Overview) => setOverview((now) => ({ ...now, ...part }));
    myOrders({ query: { page: 1, limit: 1 } }).then(
      (r) => add({ orders: r.data ?? null }),
      () => add({ orders: null }),
    );
    addresses().then(
      (r) => add({ places: r.data ?? null }),
      () => add({ places: null }),
    );
    wishlist().then(
      (r) => add({ saved: r.data ?? null }),
      () => add({ saved: null }),
    );
  }, [id]);

  if (!user)
    return (
      <>
        <h1>
          Your <em>account</em>
        </h1>
        <p role="status">Loading your account</p>
      </>
    );
  const first = user.name?.trim().split(/\s+/)[0];
  const latest = orders?.items[0];
  const home = places?.find((a) => a.isDefault) ?? places?.[0];
  const pieces = (saved ?? []).filter((p) => wished.includes(p.id)).slice(0, 4);
  return (
    <>
      <header className="hello">
        <div>
          <h1>
            {first ? (
              <>
                Hello, <em>{first}</em>
              </>
            ) : (
              <>
                Your <em>account</em>
              </>
            )}
          </h1>
          <p>Signed in as {user.email ?? user.phone}</p>
        </div>
        <div className="under">
          {user.role === 'admin' && <Link href="/admin">Admin</Link>}
          <button className="link-button" onClick={async () => setFailed(!(await signOut()))}>
            Sign out
          </button>
        </div>
      </header>
      {failed && <p role="alert">You could not be signed out. Please try again.</p>}

      <nav className="account-links" aria-label="Your account">
        <Tile
          href="/account/orders"
          icon="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"
          name="Your orders"
          about="See what you bought and follow a parcel"
          now={orders ? count(orders.total, 'order') : ''}
        />
        <Tile
          href="/account/addresses"
          icon="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z"
          name="Your addresses"
          about="Where we send your pieces"
          now={places ? count(places.length, 'address', 'addresses') : ''}
        />
        <Tile
          href="/wishlist"
          icon="M12 20S4 14.800 4 9.200A4.400 4.400 0 0 1 12 6.800 4.400 4.400 0 0 1 20 9.200C20 14.800 12 20 12 20z"
          name="Your wishlist"
          about="Pieces you saved for later"
          now={count(wished.length, 'piece')}
        />
      </nav>

      <div className="account-boxes">
        <section>
          <h2>{latest ? 'Your latest order' : 'Your orders'}</h2>
          {latest ? (
            <ul className="order-cards">
              <OrderCard order={latest} />
            </ul>
          ) : (
            <div className="account-box quiet-box">
              {orders === undefined && <p role="status">Loading your orders</p>}
              {orders === null && <p role="alert">Your orders could not be loaded. Please refresh the page.</p>}
              {orders && (
                <>
                  <p>Nothing bought yet. Your first order will be shown here, with every step until it reaches you.</p>
                  <Link href="/shop" className="btn">
                    See all pieces
                  </Link>
                </>
              )}
            </div>
          )}
        </section>
        <section>
          <h2>Your details</h2>
          <div className="account-box">
            <Name user={user} />
            <div className="form">
              <Contact kind="phone" value={user.phone} />
              {user.role === 'admin' ? <Shown name="Email" value={user.email} /> : <Contact kind="email" value={user.email} />}
            </div>
            <div className="field">
              <span className="name">We send to</span>
              {home ? (
                <div>
                  <AddressLines a={home} />
                </div>
              ) : (
                <span>{places ? 'No address yet' : ''}</span>
              )}
              <div className="under">
                <Link href="/account/addresses">{home ? 'Change or add' : 'Add an address'}</Link>
              </div>
            </div>
          </div>
        </section>
      </div>

      {pieces.length > 0 && (
        <section className="account-saved">
          <div className="top">
            <h2>Saved for later</h2>
            <Link href="/wishlist" className="underlined">
              See your wishlist
            </Link>
          </div>
          <div className="grid">
            {pieces.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

const count = (n: number, one: string, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : '');

function Tile({ href, icon, name, about, now }: { href: string; icon: string; name: string; about: string; now: string }) {
  return (
    <Link href={href}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icon} />
      </svg>
      <strong>{name}</strong>
      <span>{about}</span>
      {now && <span className="now">{now}</span>}
    </Link>
  );
}

function Name({ user }: { user: UserOut }) {
  const [saved, setSaved] = useState(false);
  const { form, errors, busy } = useForm({
    schema: zProfilePatch,
    send: (body) => editMe({ body: { name: body.name ?? null } }),
    done: (data) => {
      if (data) void signedIn(data);
      setSaved(true);
    },
  });
  return (
    <form className="form" {...form} onChange={() => setSaved(false)}>
      <Field name="name" label="Your name" autoComplete="name" defaultValue={user.name ?? ''} error={errors.name ?? errors['']} />
      <div>
        <button className="btn outline" disabled={busy}>
          {saved ? 'Saved' : 'Save name'}
        </button>
      </div>
    </form>
  );
}

function Shown({ name, value }: { name: string; value: string | null }) {
  return (
    <div className="field">
      <span className="name">{name}</span>
      <span>{value ?? 'Not added'}</span>
    </div>
  );
}

function Contact({ kind, value }: { kind: 'phone' | 'email'; value: string | null }) {
  const name = kind === 'phone' ? 'Mobile number' : 'Email';
  const [step, setStep] = useState<'shown' | 'ask' | { to: string }>('shown');
  const ask = useForm({
    schema: zCodeRequest,
    send: (body) => sendCode({ body }),
    done: (_, body) => setStep({ to: body.contact }),
  });
  const enter = useForm({
    schema: zCodeLogin,
    read: (f) => ({ contact: typeof step === 'object' ? step.to : '', code: f.get('code') }),
    send: (body) => setContact({ body }),
    done: (data) => {
      if (data) void signedIn(data);
      setStep('shown');
    },
  });
  if (step === 'shown')
    return (
      <div className="field">
        <span className="name">{name}</span>
        <span className="under">
          <span>{value ?? 'Not added'}</span>
          <button className="link-button" onClick={() => setStep('ask')}>
            {value ? 'Change' : 'Add'}
            <span className="hidden-text"> {name}</span>
          </button>
        </span>
      </div>
    );
  if (step === 'ask')
    return (
      <form className="form" key="ask" {...ask.form}>
        <Field
          name="contact"
          required
          type={kind === 'phone' ? 'tel' : 'email'}
          label={`New ${name.toLowerCase()}`}
          autoFocus
          error={ask.errors.contact ?? ask.errors['']}
        />
        <div className="under">
          <button className="link-button" disabled={ask.busy}>
            Send me a code
          </button>
          <button type="button" className="link-button" onClick={() => setStep('shown')}>
            Cancel
          </button>
        </div>
      </form>
    );
  return (
    <form className="form" key="enter" {...enter.form}>
      <Field
        name="code"
        required
        label={`6-digit code sent to ${step.to}`}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        error={enter.errors.code ?? enter.errors.contact ?? enter.errors['']}
      />
      <div className="under">
        <button className="link-button" disabled={enter.busy}>
          Save
        </button>
        <button type="button" className="link-button" onClick={() => setStep('shown')}>
          Cancel
        </button>
      </div>
    </form>
  );
}
