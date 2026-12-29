'use client';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { STATUS_NAMES, STATUS_OPTIONS, categoryOptions } from '@/admin/options';
import { Head, Mini, Pager, Waiting } from '@/admin/ui';
import { act, useLoad } from '@/admin/useLoad';
import { editProduct, listCategories, listProducts } from '@/api/sdk.gen';
import type { PublishStatus } from '@/api/types.gen';
import { metalName, rupees } from '@/lib/format';
import { Select } from '@/components/Select';

export default function Products() {
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState('');
  const [categoryId, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [problem, setProblem] = useState('');
  const q = useDeferredValue(typed.trim());
  const query = {
    q: q || undefined,
    status: (status || undefined) as PublishStatus | undefined,
    categoryId: categoryId || undefined,
    page,
  };
  const { data, error, reload } = useLoad(() => listProducts({ query }), JSON.stringify(query));
  const { data: categories } = useLoad(listCategories);
  const filter = (set: (v: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  return (
    <>
      <Head title="Products">
        <Link href="/admin/products/new" className="btn">
          Add product
        </Link>
      </Head>
      <div className="tools-row">
        <div className="field">
          <label htmlFor="q">Find by name</label>
          <input id="q" type="search" maxLength={80} value={typed} onChange={(e) => filter(setTyped)(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <Select
            id="status"
            value={status}
            onChange={filter(setStatus)}
            options={[{ value: '', label: 'All' }, ...STATUS_OPTIONS]}
          />
        </div>
        <div className="field">
          <label htmlFor="category">Category</label>
          <Select
            id="category"
            value={categoryId}
            onChange={filter(setCategory)}
            options={[{ value: '', label: 'All' }, ...categoryOptions(categories ?? [])]}
          />
        </div>
      </div>
      {problem && (
        <p className="wrong" role="alert" style={{ marginBottom: 16 }}>
          {problem}
        </p>
      )}
      {!data ? (
        <Waiting error={error} />
      ) : (
        <>
          <div className="table-box">
            <table>
              <thead>
                <tr>
                  <th>
                    <span className="hidden-text">Photo</span>
                  </th>
                  <th>Name</th>
                  <th>Metal</th>
                  <th className="number">Price</th>
                  <th className="number">In stock</th>
                  <th>Status</th>
                  <th>New arrival</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Mini url={p.image?.url} />
                    </td>
                    <td>
                      <Link className="name" href={`/admin/products/${p.id}`}>
                        {p.name}
                      </Link>
                      <div className="quiet">{p.category}</div>
                    </td>
                    <td>{metalName(p.metal, p.purity)}</td>
                    <td className="number">
                      {rupees(p.pricePaise)}
                      {p.salePricePaise && <div className="quiet">Offer {rupees(p.salePricePaise)}</div>}
                    </td>
                    <td className="number">{p.quantity}</td>
                    <td>
                      <span className={`tag ${p.status === 'published' ? 'good' : ''}`}>{STATUS_NAMES[p.status]}</span>
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Show ${p.name} in New arrivals`}
                        checked={p.isNewArrival}
                        onChange={async (e) => {
                          const body = { isNewArrival: e.target.checked };
                          setProblem(await act(editProduct({ path: { id: p.id }, body })));
                          reload();
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...data} go={setPage} />
        </>
      )}
    </>
  );
}
