'use client';
import { useState } from 'react';
import { Head, Pager, Waiting, when } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { subscribers } from '@/api/sdk.gen';

export default function Newsletter() {
  const [page, setPage] = useState(1);
  const { data, error } = useLoad(() => subscribers({ query: { page, limit: 50 } }), String(page));
  if (!data) return <Waiting error={error} />;
  return (
    <>
      <Head title="Newsletter" />
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Email</th>
              <th>Joined</th>
              <th>Left</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((s) => (
              <tr key={s.email}>
                <td>{s.email}</td>
                <td>{when(s.consentAt)}</td>
                <td>{when(s.unsubscribedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...data} go={setPage} />
    </>
  );
}
