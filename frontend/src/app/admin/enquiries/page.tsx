'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Head, Pager, Waiting, when } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { editEnquiry, listEnquiries } from '@/api/sdk.gen';
import type { EnquiryKind, EnquiryStatus } from '@/api/types.gen';
import { Select, optionsOf } from '@/components/Select';

const STATUS: Record<EnquiryStatus, string> = { new: 'New', contacted: 'Contacted', closed: 'Closed' };
const KIND: Record<EnquiryKind, string> = { product: 'About a piece', call: 'Call me', general: 'Message' };

export default function Enquiries() {
  const [status, setStatus] = useState<EnquiryStatus | ''>('new');
  const [page, setPage] = useState(1);
  const [problem, setProblem] = useState('');
  const query = { status: status || undefined, page, limit: 20 };
  const { data, error, reload } = useLoad(() => listEnquiries({ query }), JSON.stringify(query));

  return (
    <>
      <Head title="Enquiries" />
      <div className="tools-row">
        <div className="field">
          <label htmlFor="status">Show</label>
          <Select
            id="status"
            value={status}
            onChange={(v) => {
              setStatus(v as EnquiryStatus | '');
              setPage(1);
            }}
            options={[{ value: '', label: 'All' }, ...optionsOf(STATUS)]}
          />
        </div>
      </div>
      {problem && <p className="wrong">{problem}</p>}
      {!data ? (
        <Waiting error={error} />
      ) : (
        <>
          <div className="cards">
            {data.items.length === 0 && <p className="quiet">Nothing here.</p>}
            {data.items.map((e) => (
              <article key={e.id} className="panel enquiry" style={{ margin: 0 }}>
                <div>
                  <strong>{e.name}</strong> <span className="tag">{KIND[e.kind]}</span>
                  <div className="quiet">
                    No. {e.referenceNo}, {when(e.createdAt)}
                  </div>
                  {e.productName && (
                    <div>
                      <Link href={`/products/${e.productSlug}`} target="_blank">
                        {e.productName}
                      </Link>
                      {e.size && `, size ${e.size}`}
                    </div>
                  )}
                  {e.preferredAt && <div>Wants a call on {when(e.preferredAt)}</div>}
                  <div>
                    {e.phone && <a href={`tel:${e.phone}`}>{e.phone}</a>} {e.email && <a href={`mailto:${e.email}`}>{e.email}</a>}
                  </div>
                  {e.message && <p className="message">{e.message}</p>}
                </div>
                <div className="field">
                  <label htmlFor={`s-${e.id}`}>Status</label>
                  <Select
                    id={`s-${e.id}`}
                    value={e.status}
                    onChange={async (v) => {
                      setProblem(await act(editEnquiry({ path: { id: e.id }, body: { status: v as EnquiryStatus } })));
                      reload();
                    }}
                    options={optionsOf(STATUS)}
                  />
                </div>
              </article>
            ))}
          </div>
          <Pager {...data} go={setPage} />
        </>
      )}
    </>
  );
}
