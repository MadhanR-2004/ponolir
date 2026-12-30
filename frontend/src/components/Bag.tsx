'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CartLine, CartOut } from '@/api/types.gen';
import { loadCart, removePiece, setQuantity, useCart } from '@/lib/cart';
import { rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Photo } from './Photo';

export function Bag() {
  const cart = useCart();
  const user = useSession();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const known = user !== undefined;
  useEffect(() => {
    if (known) void loadCart().then(setProblem); // prices and stock as they are now
  }, [known]);
  const run = async (call: Promise<string>) => {
    setBusy(true);
    setProblem(await call);
    setBusy(false);
  };

  if (!cart || !known) return problem ? <p role="alert">{problem}</p> : <p role="status">Loading your bag</p>;
  if (cart.items.length === 0)
    return (
      <div className="empty">
        <h2>Your bag is empty</h2>
        <p>Pieces you add will wait for you here.</p>
        <Link href="/shop" className="btn">
          See all pieces
        </Link>
      </div>
    );
  return (
    <div className="bag" aria-busy={busy}>
      <ul className="lines">
        {cart.items.map((x) => (
          <Line key={`${x.productId} ${x.size}`} line={x} busy={busy} run={run} />
        ))}
      </ul>
      <aside className="sum">
        <Totals of={cart} />
        {problem && (
          <p className="wrong" role="alert">
            {problem}
          </p>
        )}
        {cart.ready ? (
          <Link href="/checkout" className="btn wide">
            Go to checkout
          </Link>
        ) : (
          <p role="status">Please change or remove the pieces marked above. Then you can go on.</p>
        )}
        {user === null && cart.ready && <p className="fine">You will be asked to sign in, so you can follow your order.</p>}
      </aside>
    </div>
  );
}

function Line({ line: x, busy, run }: { line: CartLine; busy: boolean; run: (call: Promise<string>) => void }) {
  const most = Math.max(x.most, 1);
  return (
    <li>
      <Link href={`/products/${x.slug}`} tabIndex={-1} aria-hidden="true">
        <Photo image={x.image} sizes="120px" />
      </Link>
      <div>
        <Link href={`/products/${x.slug}`} className="name">
          {x.name}
        </Link>
        {x.size && <div>Size {x.size}</div>}
        {x.problem && (
          <div className="wrong" role="status">
            {x.problem}
          </div>
        )}
        <div className="under">
          {x.most > 0 && (
            <span className="stepper">
              <button aria-label={`One less ${x.name}`} disabled={busy || x.quantity <= 1} onClick={() => run(setQuantity(x, Math.min(x.quantity - 1, most)))}>
                −
              </button>
              <span aria-label="Quantity">{x.quantity}</span>
              <button aria-label={`One more ${x.name}`} disabled={busy || x.quantity >= most} onClick={() => run(setQuantity(x, x.quantity + 1))}>
                +
              </button>
            </span>
          )}
          <button className="link-button" disabled={busy} onClick={() => run(removePiece(x))}>
            Remove<span className="hidden-text"> {x.name}</span>
          </button>
        </div>
      </div>
      <div className="cost">{x.pricePaise !== null && rupees(x.pricePaise * x.quantity)}</div>
    </li>
  );
}

type Sum = Pick<CartOut, 'subtotalPaise' | 'shippingPaise' | 'totalPaise'> & { shippingFromPaise?: number };

export function Totals({ of }: { of: Sum }) {
  const saves = of.shippingPaise - (of.shippingFromPaise ?? of.shippingPaise); // not 0 until the address is known
  const range = (most: number) => (saves ? `${most > saves ? rupees(most - saves) : 'Free'} to ${rupees(most)}` : rupees(most));
  return (
    <>
      <dl className="totals">
        <dt>Pieces</dt>
        <dd>{rupees(of.subtotalPaise)}</dd>
        <dt>Shipping</dt>
        <dd>{of.shippingPaise ? range(of.shippingPaise) : 'Free'}</dd>
        <dt className="last">Total</dt>
        <dd className="last">{range(of.totalPaise)}</dd>
      </dl>
      {saves > 0 && <p className="fine">Shipping depends on your state. You see the exact amount when you choose the address.</p>}
    </>
  );
}
