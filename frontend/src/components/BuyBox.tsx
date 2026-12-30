'use client';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { ProductDetail } from '@/api/types.gen';
import { addPiece } from '@/lib/cart';
import { rupees } from '@/lib/format';
import { setSaved, useSaved } from '@/lib/saved';
import { useSession } from '@/lib/session';
import { Price } from './Price';
import { SignIn } from './SignIn';

/** Price, size and the two buttons. A piece without a price, or that is sold out, offers a call instead. `children` is the line under the price. */
export function BuyBox({ product: p, children }: { product: ProductDetail; children: ReactNode }) {
  const [chosen, setChosen] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [bag, setBag] = useState<'busy' | 'added' | { problem: string }>();
  const [asking, setAsking] = useState(false);
  const user = useSession();
  const saved = useSaved().includes(p.id);
  const size = p.sizes.find((s) => s.size === chosen);
  const price = size ?? p;
  const onRequest = price.pricePaise === null;
  const soldOut = size ? !size.available : !p.available;

  async function add() {
    if (p.sizes.length > 0 && !chosen) return setBag({ problem: 'Choose a size first' });
    setBag('busy');
    const problem = await addPiece({ productId: p.id, size: chosen, quantity: 1 }).catch(() => 'We could not reach the shop. Please try again');
    setBag(problem ? { problem } : 'added');
  }

  async function keep(wanted: boolean, justSignedIn = false) {
    if (user === null && !justSignedIn) return setAsking(true);
    setAsking(false);
    const result = await setSaved(p.id, wanted);
    setAsking(result === 'signIn');
    setFailed(result === 'failed');
  }

  return (
    <>
      <div aria-live="polite">
        <Price
          price={price.pricePaise}
          before={price.listPricePaise}
          percent={price.offerPercent}
          from={!size && p.hasMorePrices}
        />
      </div>
      {children}

      {p.sizes.length > 0 && (
        <div className="group">
          <div className="top">
            <span className="label">Size</span>
            <Link href="/pages/size-guide" className="label strong underlined">
              Size guide
            </Link>
          </div>
          <div className="opts">
            {p.sizes.map((s) => (
              <button
                key={s.size}
                className={`opt ${s.size === chosen ? 'on' : ''} ${s.available ? '' : 'out'}`}
                aria-pressed={s.size === chosen}
                onClick={() => {
                  setChosen(s.size === chosen ? undefined : s.size);
                  setBag(undefined);
                }}
              >
                {s.size}
                {p.hasMorePrices && s.pricePaise !== null && <small>{rupees(s.pricePaise)}</small>}
                {!s.available && <span className="hidden-text"> (not in stock)</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {(onRequest || soldOut) && (
        <p role="status" style={{ marginTop: 16 }}>
          {onRequest
            ? 'Book a call and we will tell you the price.'
            : `${size ? 'This size is' : 'This piece is'} sold out. Book a call and we can make one for you.`}
        </p>
      )}

      <div className="buy">
        {onRequest || soldOut ? (
          <Link href={`/book-a-call?piece=${p.slug}`} className="btn">
            Book a call
          </Link>
        ) : (
          <button className="btn" disabled={bag === 'busy'} onClick={add}>
            {bag === 'busy' ? 'One moment' : 'Add to bag'}
          </button>
        )}
        <button className="btn outline save" aria-pressed={saved} onClick={() => keep(!saved)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21S3 15.2 3 8.9A4.9 4.9 0 0 1 12 6.200 4.900 4.900 0 0 1 21 8.900C21 15.200 12 21 12 21Z" />
          </svg>
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
      <div role="status" className="bag-news">
        {bag === 'added' && (
          <p>
            Added to your bag.{' '}
            <Link href="/bag" className="underlined">
              See your bag
            </Link>
          </p>
        )}
        {typeof bag === 'object' && <p className="wrong">{bag.problem}</p>}
      </div>
      {failed && <p role="alert">This could not be saved. Your wishlist may be full.</p>}

      {asking && <AskSignIn name={p.name} done={() => keep(true, true)} close={() => setAsking(false)} />}
    </>
  );
}

function AskSignIn({ name, done, close }: { name: string; done: () => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="ask-sign-in"
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <button className="close" aria-label="Close" onClick={() => dialog.current?.close()}>
        ×
      </button>
      <h2 id="ask-sign-in">Sign in to save this piece</h2>
      <p className="about">We will add {name} to your wishlist, and you can see it on any device.</p>
      <SignIn done={done} />
    </dialog>
  );
}
