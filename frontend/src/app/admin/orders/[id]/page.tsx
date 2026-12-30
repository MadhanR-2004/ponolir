'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { RecordForm } from '@/admin/RecordForm';
import type { FieldSpec, Values } from '@/admin/fields';
import { DONE, PAYMENT, REFUND, STATUS, tagFor } from '@/admin/orders';
import { Head, Mini, Modal, Waiting, when } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { cancelOrder, editOrder, getOrder, refundOrder } from '@/api/sdk.gen';
import type { OrderAdminOut } from '@/api/types.gen';
import { zCancelIn, zOrderPatch, zRefundIn } from '@/api/zod.gen';
import { OrderSteps } from '@/components/OrderSteps';
import { AddressLines } from '@/components/AddressForm';
import { COURIERS, linkFor, makesLink } from '@/lib/couriers';
import { rupees } from '@/lib/format';

const PARCEL: FieldSpec[] = [
  { type: 'select', name: 'courier', must: true, label: 'Courier', empty: 'Choose', options: [...COURIERS.map((c) => ({ value: c, label: c })), { value: 'other', label: 'Another courier' }] },
  { type: 'text', name: 'otherCourier', label: 'Name of the courier', must: true, when: (v) => v.courier === 'other' },
  { type: 'text', name: 'trackingNumber', label: 'Tracking number', hint: 'On the receipt of the courier. It is also called AWB or consignment number' },
  { type: 'text', name: 'trackingUrl', label: 'Link to follow the parcel', hint: 'Copy it from the website of the courier. It starts with https://', when: (v) => !makesLink(v.courier) },
];
const parcelOf = (o: OrderAdminOut): Values => {
  const known = !o.courier || COURIERS.includes(o.courier);
  return { courier: known ? o.courier : 'other', otherCourier: known ? null : o.courier, trackingNumber: o.trackingNumber, trackingUrl: o.trackingUrl };
};
const parcelShape = ({ otherCourier, ...v }: Values): Values => {
  const courier = (v.courier === 'other' ? otherCourier : v.courier) as string | null;
  const trackingUrl = makesLink(courier) ? linkFor(courier, v.trackingNumber as string | null) : v.trackingUrl;
  return { ...v, courier, trackingUrl };
};

export default function Order() {
  const { id } = useParams<{ id: string }>();
  const { data: o, error, reload } = useLoad(() => getOrder({ path: { id } }), id);
  const [open, setOpen] = useState<'cancel' | 'refund'>();
  if (!o) return <Waiting error={error} />;
  const path = { id };
  const finished = () => {
    setOpen(undefined);
    reload();
  };
  return (
    <div className="order-page">
      <Link href="/admin/orders" className="back underlined no-print">
        Back to the orders
      </Link>
      <Head title={`Order ${o.orderNumber}`}>
        <span className={`tag ${tagFor(o.status)}`}>{STATUS[o.status]}</span>
        <button className="btn outline no-print" onClick={() => print()}>
          Print
        </button>
      </Head>

      <p className="quiet">Bought {when(o.createdAt)}</p>

      <div className="no-print">
        <OrderSteps status={o.status} names={DONE} steps={o.events} />
      </div>

      <NextStep key={o.status} order={o} reload={reload} />

      <div className="order-boxes">
        <section className="panel">
          <h2>Send to</h2>
          <p>
            <AddressLines
              a={{ name: o.shipName, phone: o.shipPhone, line1: o.shipLine1, line2: o.shipLine2, city: o.shipCity, state: o.shipState, pincode: o.shipPincode }}
            />
          </p>
          <p className="no-print">
            <a href={`tel:${o.shipPhone}`}>Call</a>
            {o.email && ' or write to '}
            {o.email && <a href={`mailto:${o.email}`}>{o.email}</a>}
          </p>
        </section>
        <section className="panel">
          <h2>Pieces</h2>
          <ul className="order-items">
            {o.items.map((i) => (
              <li key={`${i.productId} ${i.size}`}>
                <Mini url={i.image?.url} />
                <span>
                  <Link href={`/admin/products/${i.productId}`}>{i.name}</Link>
                  {i.size && `, size ${i.size}`} × {i.quantity}
                </span>
                <span className="number">{rupees(i.pricePaise * i.quantity)}</span>
              </li>
            ))}
            <li>
              <span>Shipping</span>
              <span className="number">{o.shippingPaise ? rupees(o.shippingPaise) : 'Free'}</span>
            </li>
            <li>
              <strong>Total</strong>
              <strong className="number">{rupees(o.totalPaise)}</strong>
            </li>
          </ul>
          {o.taxPaise > 0 && <p className="quiet">Includes {rupees(o.taxPaise)} GST</p>}
          {o.invoiceNumber && <p className="quiet">Invoice number {o.invoiceNumber}</p>}
        </section>
      </div>

      <section className="panel no-print">
        <h2>Payment</h2>
        {o.payments.length === 0 && <p className="quiet">The customer has not opened the payment window.</p>}
        {o.payments.map((p) => (
          <p key={p.id}>
            {PAYMENT[p.status]} {rupees(p.amountPaise)}
            {p.method && ` by ${p.method}`}
            {p.paidAt && `, ${when(p.paidAt)}`}
            {p.error && `. ${p.error}`}
            <br />
            <span className="quiet">
              {p.gateway === 'test' ? 'Test payment, no real money' : 'Razorpay'}: {p.gatewayPaymentId ?? p.gatewayOrderId}
            </span>
          </p>
        ))}
        {o.refunds.map((r) => (
          <p key={r.id}>
            Refund {rupees(r.amountPaise)}, {when(r.createdAt)}: <strong>{REFUND[r.status]}</strong>
            <br />
            <span className="quiet">{r.reason}</span>
          </p>
        ))}
        <div className="move">
          {o.refundablePaise > 0 && (
            <button className="btn outline small" onClick={() => setOpen('refund')}>
              Send money back
            </button>
          )}
          {o.canCancel && (
            <button className="btn danger small" onClick={() => setOpen('cancel')}>
              Cancel the order
            </button>
          )}
        </div>
      </section>

      {['shipped', 'delivered'].includes(o.status) && (
        <section className="panel no-print">
          <h2>Parcel</h2>
          {o.trackingUrl ? (
            <p>
              <a href={o.trackingUrl} className="btn outline small" target="_blank" rel="noreferrer">
                Follow the parcel at {o.courier}
              </a>
            </p>
          ) : (
            <p className="quiet">Add the link, so that the customer can follow the parcel.</p>
          )}
          <RecordForm
            panels={[{ fields: PARCEL }]}
            schema={zOrderPatch}
            initial={parcelOf(o)}
            shape={parcelShape}
            save={(body) => editOrder({ path, body })}
          />
        </section>
      )}

      <section className="panel no-print">
        <h2>Your own note</h2>
        <RecordForm
          panels={[{ fields: [{ type: 'textarea', name: 'adminNote', label: 'Only admins see this', rows: 3 }] }]}
          schema={zOrderPatch}
          initial={{ adminNote: o.adminNote }}
          save={(body) => editOrder({ path, body })}
        />
      </section>

      <section className="panel no-print">
        <h2>What happened</h2>
        <ul className="order-events">
          {o.events.map((e) => (
            <li key={e.createdAt}>
              <span className="quiet">{when(e.createdAt)}</span> {STATUS[e.status]}
              {e.note && `. ${e.note}`} {e.by && <span className="quiet">({e.by})</span>}
            </li>
          ))}
        </ul>
      </section>

      {open === 'cancel' && (
        <Modal title="Cancel this order?" close={() => setOpen(undefined)}>
          <p className="about">
            The pieces go back in stock{o.refundablePaise > 0 && ` and ${rupees(o.refundablePaise)} goes back to the customer`}. This cannot be undone.
          </p>
          <RecordForm
            isNew
            panels={[{ fields: [{ type: 'text', name: 'reason', label: 'Reason, for your own records' }] }]}
            schema={zCancelIn}
            initial={{}}
            label="Cancel the order"
            save={(body) => cancelOrder({ path, body })}
            done={finished}
          />
        </Modal>
      )}
      {open === 'refund' && (
        <Modal title="Send money back" close={() => setOpen(undefined)}>
          <p className="about">Up to {rupees(o.refundablePaise)}. The order itself does not change.</p>
          <RecordForm
            isNew
            panels={[
              {
                fields: [
                  { type: 'money', name: 'amountPaise', label: 'Amount in rupees' },
                  { type: 'text', name: 'reason', label: 'Reason, for your own records' },
                ],
              },
            ]}
            schema={zRefundIn}
            initial={{}}
            label="Send it back"
            save={(body) => refundOrder({ path, body })}
            done={finished}
          />
        </Modal>
      )}
    </div>
  );
}

/** The one thing to do now, at the top of the page. */
function NextStep({ order: o, reload }: { order: OrderAdminOut; reload: () => void }) {
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const path = { id: o.id };
  if (o.next === 'shipped')
    return (
      <section className="panel next no-print">
        <h2>Next: send the parcel</h2>
        <RecordForm
          isNew
          panels={[{ fields: PARCEL }]}
          schema={zOrderPatch}
          initial={parcelOf(o)}
          shape={parcelShape}
          label="Mark as sent"
          save={(body) => editOrder({ path, body: { ...body, status: 'shipped' } })}
          done={reload}
        />
      </section>
    );
  if (!o.next)
    return o.status === 'pending_payment' ? (
      <section className="panel next no-print">
        <p>
          Do not send anything yet. The customer has not paid. The order cancels itself {o.expiresAt && `after ${when(o.expiresAt)}`} and the pieces go back in stock.
        </p>
      </section>
    ) : null;
  const packing = o.next === 'packed';
  return (
    <section className="panel next no-print">
      <h2>{packing ? 'Next: pack the pieces' : 'Next: wait until it arrives'}</h2>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const wrong = await act(editOrder({ path, body: { status: o.next! } }));
          setProblem(wrong);
          setBusy(false);
          reload();
        }}
      >
        {packing ? 'Mark as packed' : 'Mark as delivered'}
      </button>
      {problem && (
        <p className="wrong" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
