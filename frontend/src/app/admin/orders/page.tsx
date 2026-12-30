'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { STATUS, tagFor } from '@/admin/orders';
import { Head, Mini, Pager, Waiting, when } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { listOrders, orderCounts } from '@/api/sdk.gen';
import type { OrderStatus } from '@/api/types.gen';
import { rupees } from '@/lib/format';

const TABS: [OrderStatus | '', string][] = [
  ['', 'All'],
  ...(['confirmed', 'packed', 'shipped', 'delivered', 'pending_payment', 'cancelled'] as const).map((s): [OrderStatus, string] => [s, STATUS[s]]),
];

function List() {
  const start = useSearchParams().get('status') ?? '';
  const [status, setStatus] = useState<OrderStatus | ''>(start in STATUS ? (start as OrderStatus) : '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = { status: status || undefined, q: q || undefined, page, limit: 25 };
  const { data, error } = useLoad(() => listOrders({ query }), JSON.stringify(query));
  const { data: counts } = useLoad(orderCounts);
  return (
    <>
      <Head title="Orders" />
      <div className="filter-tabs" role="group" aria-label="Show">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            aria-pressed={status === value}
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
          >
            {label}
            {counts && <Count n={value ? (counts[value] ?? 0) : Object.values(counts).reduce((a, b) => a + b, 0)} />}
          </button>
        ))}
      </div>
      <div className="tools-row">
        <form
          className="field"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(String(new FormData(e.currentTarget).get('q')).trim());
            setPage(1);
          }}
        >
          <label htmlFor="q">Search, then press Enter</label>
          <input id="q" name="q" type="search" placeholder="Order, name, phone, parcel" maxLength={80} />
        </form>
      </div>
      {!data ? (
        <Waiting error={error} />
      ) : (
        <>
          <div className="table-box">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Pieces</th>
                  <th>Status</th>
                  <th className="number">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/admin/orders/${o.id}`} className="name">
                        {o.orderNumber}
                      </Link>
                      <div className="quiet">{when(o.createdAt)}</div>
                    </td>
                    <td>
                      {o.shipName}
                      <div className="quiet">{o.shipCity}</div>
                    </td>
                    <td>
                      <div className="with-mini">
                        <Mini url={o.items[0]?.image?.url} />
                        <span>{o.items.map((i) => `${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(', ')}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`tag ${tagFor(o.status)}`}>{STATUS[o.status]}</span>
                      {o.courier && (
                        <div className="quiet">
                          {o.courier} {o.trackingNumber}
                        </div>
                      )}
                    </td>
                    <td className="number">{rupees(o.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.items.length === 0 && <p className="quiet none">
                {q ? 'No order matches your search.' : status ? 'No orders in this step.' : 'No orders yet. They appear here as soon as somebody buys a piece.'}
              </p>}
          </div>
          <Pager {...data} go={setPage} />
        </>
      )}
    </>
  );
}

export default function Orders() {
  return (
    <Suspense>
      <List />
    </Suspense>
  );
}

const Count = ({ n }: { n: number }) => <span className={n ? 'count' : 'count none'}>{n}</span>;
