'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { addresses, placeOrder } from '@/api/sdk.gen';
import type { AddressOut, CartOut, UserOut } from '@/api/types.gen';
import { zOrderIn } from '@/api/zod.gen';
import { loadCart, useCart } from '@/lib/cart';
import { check, errorsFrom } from '@/lib/forms';
import { rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import { AddressForm, AddressLines } from './AddressForm';
import { Totals } from './Bag';
import { Field } from './Field';
import { SignIn } from './SignIn';
import { usePayment } from './usePayment';

export function Checkout() {
  const user = useSession();
  const cart = useCart();
  const [paying, setPaying] = useState<CartOut>(); // the bag as it was ordered; paying empties the real one
  if (user === undefined || !cart) return <p role="status">Loading</p>;
  if (user === null)
    return (
      <div className="sign-in-first">
        <p className="about">Sign in to buy. New here? A code sent to your phone or email makes your account.</p>
        <SignIn done={() => undefined} />
      </div>
    );
  const shown = paying ?? cart;
  if (!shown.items.length)
    return (
      <div className="empty">
        <h2>Your bag is empty</h2>
        <Link href="/shop" className="btn">
          See all pieces
        </Link>
      </div>
    );
  return <Order key={user.id} user={user} cart={shown} started={setPaying} />;
}

function Order({ user, cart, started }: { user: UserOut; cart: CartOut; started: (cart?: CartOut) => void }) {
  const router = useRouter();
  const [saved, setSaved] = useState<AddressOut[]>();
  const [chosen, setChosen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState(user.email ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const request = useRef({ about: '', key: '' });
  const payment = usePayment((number, paid) => router.replace(`/account/orders/${number}${paid ? '?paid=1' : ''}`));

  useEffect(() => {
    void addresses().then(({ data }) => {
      setSaved(data ?? []);
      setChosen(data?.[0]?.id);
      if (!data) setErrors({ '': 'Your addresses could not be loaded. Please refresh the page.' });
    });
  }, []);

  // The shipping depends on the address, so the amounts are asked for again whenever they are for another one.
  const exact = !!chosen && cart.addressId === chosen;
  useEffect(() => {
    if (chosen && !exact) void loadCart(chosen).then((wrong) => wrong && setErrors({ '': wrong }));
  }, [chosen, exact]);

  function choose(id: string) {
    started(undefined); // after a payment that did not start, back to the bag as it is now
    setChosen(id);
    setAdding(false);
    setErrors({});
  }

  /** The same order gets the same key, so pressing twice, or again after a lost connection, cannot order twice. */
  function keyFor(about: string) {
    if (request.current.about !== about) request.current = { about, key: crypto.randomUUID() };
    return request.current.key;
  }

  async function buy() {
    if (busy || payment.busy) return;
    const about = JSON.stringify([chosen, email, cart]);
    const body = { requestKey: keyFor(about), addressId: chosen, email, totalPaise: cart.totalPaise };
    const { data, errors: wrong } = check(zOrderIn, body);
    if (wrong) return setErrors(wrong);
    setErrors({});
    setBusy(true);
    try {
      const { data: order, error } = await placeOrder({ body: data });
      if (order) {
        started(cart);
        await payment.pay(order.orderNumber);
      } else {
        setErrors(errorsFrom(error));
        await loadCart(chosen);
      }
    } catch {
      setErrors(errorsFrom(undefined));
    }
    setBusy(false);
  }

  const waiting = busy || payment.busy;
  const other = errors[''] ?? errors.totalPaise ?? errors.requestKey ?? payment.problem;
  return (
    <div className="bag">
      <div>
        <h2>Where should it go?</h2>
        {!saved ? (
          <p role="status">Loading your addresses</p>
        ) : (
          <>
            <div className="address-choice" role="radiogroup" aria-label="Address">
              {saved.map((a) => (
                <label key={a.id} className={a.id === chosen && !adding ? 'on' : undefined}>
                  <input
                    type="radio"
                    name="address"
                    checked={a.id === chosen && !adding}
                    onChange={() => choose(a.id)}
                  />
                  <span>
                    <AddressLines a={a} />
                  </span>
                </label>
              ))}
            </div>
            {adding || saved.length === 0 ? (
              <AddressForm
                label="Use this address"
                cancel={saved.length ? () => setAdding(false) : undefined}
                done={(a) => {
                  setSaved((now) => [a, ...(now ?? [])]);
                  choose(a.id);
                }}
              />
            ) : (
              <button className="link-button underlined" onClick={() => setAdding(true)}>
                Use another address
              </button>
            )}
            {errors.addressId && (
              <p className="wrong" role="alert">
                Choose an address first
              </p>
            )}
          </>
        )}
        <h2>Where should we write to?</h2>
        <Field
          name="email"
          type="email"
          label="Email for news about this order"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
      </div>
      <aside className="sum">
        <ul className="short">
          {cart.items.map((x) => (
            <li key={`${x.productId} ${x.size}`}>
              <span>
                {x.name}
                {x.size && `, size ${x.size}`} × {x.quantity}
                {x.problem && <span className="wrong"> {x.problem}</span>}
              </span>
              <span>{x.pricePaise !== null && rupees(x.pricePaise * x.quantity)}</span>
            </li>
          ))}
        </ul>
        <Totals of={cart} />
        {other && (
          <p className="wrong" role="alert">
            {other}
          </p>
        )}
        {cart.ready ? (
          <button className="btn wide" disabled={waiting || adding || !exact} onClick={buy}>
            {waiting ? 'One moment' : exact ? `Pay ${rupees(cart.totalPaise)}` : 'Pay'}
          </button>
        ) : (
          <Link href="/bag" className="btn wide">
            Back to your bag
          </Link>
        )}
        <p className="fine">Your pieces are kept for you while you pay. We never see your card details.</p>
      </aside>
      {payment.dialog}
    </div>
  );
}
