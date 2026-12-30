'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { cancelMyOrder, checkOrder, myOrder, myOrders } from '@/api/sdk.gen';
import type { OrderItemOut, OrderOut, OrderRow, PageOrderRow } from '@/api/types.gen';
import { loadCart } from '@/lib/cart';
import { errorsFrom } from '@/lib/forms';
import { rupees } from '@/lib/format';
import { ORDER_STATUS, REFUND_STATUS, dateOf } from '@/lib/orders';
import { useSignedIn } from '@/lib/session';
import { AddressLines } from './AddressForm';
import { Totals } from './Bag';
import { OrderSteps } from './OrderSteps';
import { Photo } from './Photo';
import { usePayment } from './usePayment';

const LIMIT = 10;

export function Orders() {
  const user = useSignedIn('/account/orders');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PageOrderRow | null>(); // null = could not be loaded
  const id = user?.id;
  useEffect(() => {
    if (id) void myOrders({ query: { page, limit: LIMIT } }).then((r) => setData(r.data ?? null));
  }, [id, page]);
  if (data === null) return <p role="alert">Your orders could not be loaded. Please refresh the page.</p>;
  if (!data) return <p role="status">Loading your orders</p>;
  if (!data.total)
    return (
      <div className="empty">
        <h2>No orders yet</h2>
        <Link href="/shop" className="btn">
          See all pieces
        </Link>
      </div>
    );
  return (
    <>
      <ul className="order-cards">
        {data.items.map((o) => (
          <OrderCard key={o.id} order={o} />
        ))}
      </ul>
      {data.total > LIMIT && (
        <div className="under">
          <button className="link-button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Newer
          </button>
          <button className="link-button" disabled={page * LIMIT >= data.total} onClick={() => setPage(page + 1)}>
            Older
          </button>
        </div>
      )}
    </>
  );
}

/** One order in short: photos, how far it is, and what can be done now. */
export function OrderCard({ order: o }: { order: OrderRow }) {
  return (
    <li>
      <div className="top">
        <div>
          <Link href={`/account/orders/${o.orderNumber}`} className="name">
            Order {o.orderNumber}
          </Link>
          <div>{dateOf(o.createdAt)}</div>
        </div>
        <div className="cost">
          {rupees(o.totalPaise)}
          <div className={`state ${o.status}`}>{ORDER_STATUS[o.status]}</div>
        </div>
      </div>
      <div className="pieces">
        {o.items.slice(0, 4).map((i) => (
          <Photo key={`${i.productId} ${i.size}`} image={i.image} sizes="80px" />
        ))}
        <p>{o.items.map((i) => `${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(', ')}</p>
      </div>
      <OrderSteps status={o.status} names={ORDER_STATUS} />
      <div className="under">
        <Link href={`/account/orders/${o.orderNumber}`} className="btn outline" aria-label={`See order ${o.orderNumber}`}>
          {o.status === 'pending_payment' ? 'Pay or cancel' : 'See details'}
        </Link>
        {o.status === 'shipped' && o.trackingUrl && (
          <a href={o.trackingUrl} className="btn" target="_blank" rel="noreferrer">
            Follow the parcel
          </a>
        )}
      </div>
    </li>
  );
}

export function OrderView({ number }: { number: string }) {
  const user = useSignedIn(`/account/orders/${number}`);
  const router = useRouter();
  const justPaid = useSearchParams().get('paid') === '1';
  const [order, setOrder] = useState<OrderOut>();
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState(false); // "really cancel?"
  const [tries, setTries] = useState(0);
  const id = user?.id;

  const load = useCallback(async () => {
    try {
      let { data, error } = await myOrder({ path: { number } });
      if (data?.status === 'pending_payment') ({ data, error } = await checkOrder({ path: { number } }));
      if (data) setOrder(data);
      setProblem(data ? '' : (Object.values(errorsFrom(error))[0] ?? ''));
    } catch {
      setProblem(errorsFrom(undefined)[''] ?? '');
    }
  }, [number]);
  const payment = usePayment((_, paid) => {
    if (paid) router.replace(`/account/orders/${number}?paid=1`);
    setTries(0);
    void load();
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once somebody is signed in
    if (id) void load();
  }, [id, load]);

  // A bank can need a moment. Ask a few times before saying that it takes longer.
  const waiting = justPaid && order?.status === 'pending_payment';
  useEffect(() => {
    if (!waiting || tries >= 12) return;
    const timer = setTimeout(() => {
      setTries(tries + 1);
      void load();
    }, 5000);
    return () => clearTimeout(timer);
  }, [waiting, tries, load]);

  if (!order) return problem ? <p role="alert">{problem}</p> : <p role="status">Loading your order</p>;
  const o = order;
  const open = o.status === 'pending_payment';
  return (
    <>
      <div role="status">
        {o.status === 'confirmed' && justPaid && (
          <p className="notice">Thank you. We have your payment, and your order is confirmed.</p>
        )}
        {waiting && (
          <p className="notice">
            {tries < 12
              ? 'We are waiting for your bank to confirm the payment. Please keep this page open for a moment.'
              : 'Your bank is taking longer than usual. You can close this page: we will confirm the order as soon as the money arrives.'}
          </p>
        )}
      </div>
      {open && !waiting && (
        <div className="notice warm">
          <p>
            {o.paymentError ? `${o.paymentError}. ` : 'This order is not paid yet. '}
            {o.expiresAt && `We keep your pieces until ${new Date(o.expiresAt).toLocaleTimeString('en-IN', { timeStyle: 'short' })}.`}
          </p>
          <div className="under">
            <button className="btn" disabled={payment.busy} onClick={() => payment.pay(number)}>
              {payment.busy ? 'One moment' : `Pay ${rupees(o.totalPaise)}`}
            </button>
            {asking ? (
              <>
                <button
                  className="link-button"
                  onClick={async () => {
                    setAsking(false);
                    const { data, error } = await cancelMyOrder({ path: { number } });
                    if (data) setOrder(data);
                    else setProblem(Object.values(errorsFrom(error))[0] ?? '');
                    void loadCart();
                  }}
                >
                  Yes, cancel it
                </button>
                <button className="link-button" onClick={() => setAsking(false)}>
                  Keep it
                </button>
              </>
            ) : (
              <button className="link-button" onClick={() => setAsking(true)}>
                Cancel this order
              </button>
            )}
          </div>
        </div>
      )}
      {(problem || payment.problem) && (
        <p className="wrong" role="alert">
          {problem || payment.problem}
        </p>
      )}
      {o.status === 'cancelled' && (
        <div className="notice warm">
          <p>This order is cancelled.</p>
          {!o.refunds.length && !o.paymentMethod && <p>If you paid and do not see it here, it goes back the way you paid.</p>}
        </div>
      )}

      <OrderSteps status={o.status} names={ORDER_STATUS} steps={o.steps} />

      <div className="bag">
        <div>
          {o.courier && (
            <section className="parcel">
              <h2>{o.status === 'delivered' ? 'Your parcel arrived' : 'Your parcel'}</h2>
              <dl>
                <dt>Sent with</dt>
                <dd>{o.courier}</dd>
                {o.trackingNumber && (
                  <>
                    <dt>Tracking number</dt>
                    <dd>{o.trackingNumber}</dd>
                  </>
                )}
              </dl>
              {o.trackingUrl && (
                <a href={o.trackingUrl} className="btn" target="_blank" rel="noreferrer">
                  Follow the parcel
                </a>
              )}
            </section>
          )}
          <h2>{o.items.length === 1 ? 'Your piece' : 'Your pieces'}</h2>
          <Items items={o.items} />
        </div>
        <aside className="summary">
          <h2>Summary</h2>
          <Totals of={o} />
          {o.taxPaise > 0 && <p className="fine">The total includes {rupees(o.taxPaise)} GST.</p>}
          {o.invoiceNumber && <p className="fine">Invoice number {o.invoiceNumber}</p>}
          {o.refunds.map((r) => (
            <p key={r.createdAt}>
              Refund of {rupees(r.amountPaise)}: {REFUND_STATUS[r.status]}.
            </p>
          ))}
          <h3>Going to</h3>
          <p>
            <AddressLines
              a={{ name: o.shipName, phone: o.shipPhone, line1: o.shipLine1, line2: o.shipLine2, city: o.shipCity, state: o.shipState, pincode: o.shipPincode }}
            />
          </p>
          <h3>Need help?</h3>
          <div className="under">
            <Link href="/book-a-call">Book a call</Link>
            <Link href="/pages/contact">Send a message</Link>
          </div>
        </aside>
      </div>
      {payment.dialog}
    </>
  );
}

function Items({ items }: { items: OrderItemOut[] }) {
  return (
    <ul className="lines">
      {items.map((i) => (
        <li key={`${i.productId} ${i.size}`}>
          <Photo image={i.image} sizes="120px" />
          <div>
            {i.slug ? (
              <Link href={`/products/${i.slug}`} className="name">
                {i.name}
              </Link>
            ) : (
              <span className="name">{i.name}</span>
            )}
            {i.size && <div>Size {i.size}</div>}
            <div>Quantity {i.quantity}</div>
          </div>
          <div className="cost">{rupees(i.pricePaise * i.quantity)}</div>
        </li>
      ))}
    </ul>
  );
}
