'use client';
import { useState } from 'react';
import { RecordForm } from '@/admin/RecordForm';
import type { FieldSpec, Values } from '@/admin/fields';
import { Head, Modal, Pager, Waiting, when } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { addAdmin, editUser, listUsers } from '@/api/sdk.gen';
import type { UserRole, UserRow } from '@/api/types.gen';
import { zAdminIn, zUserPatch } from '@/api/zod.gen';
import { useSession } from '@/lib/session';
import { Select } from '@/components/Select';

const ROLES = [
  { value: 'customer', label: 'Customer' },
  { value: 'admin', label: 'Admin' },
];
const PASSWORD: FieldSpec = { type: 'password', name: 'password', label: 'Password', hint: '12 characters or more' };

export default function People() {
  const me = useSession();
  const [role, setRole] = useState<UserRole | ''>('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<UserRow | 'new'>();
  const query = { role: role || undefined, page };
  const { data, error, reload } = useLoad(() => listUsers({ query }), JSON.stringify(query));
  const done = () => {
    setOpen(undefined);
    reload();
  };
  if (!data) return <Waiting error={error} />;
  const own = open !== 'new' && open?.id === me?.id;

  return (
    <>
      <Head title="People">
        <button className="btn" onClick={() => setOpen('new')}>
          Add admin
        </button>
      </Head>
      <div className="tools-row">
        <div className="field">
          <label htmlFor="role">Show</label>
          <Select
            id="role"
            value={role}
            onChange={(v) => {
              setRole(v as UserRole | '');
              setPage(1);
            }}
            options={[{ value: '', label: 'Everyone' }, { value: 'customer', label: 'Customers' }, { value: 'admin', label: 'Admins' }]}
          />
        </div>
      </div>
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Contact</th>
              <th>Role</th>
              <th>Last sign-in</th>
              <th>Access</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((u) => (
              <tr key={u.id}>
                <td>
                  <button className="link-button name" onClick={() => setOpen(u)}>
                    {u.name ?? 'No name yet'}
                  </button>
                </td>
                <td>
                  {u.email}
                  {u.phone && <div className="quiet">{u.phone}</div>}
                </td>
                <td>{u.role === 'admin' ? 'Admin' : 'Customer'}</td>
                <td>{when(u.lastLoginAt)}</td>
                <td>{u.isActive ? 'Open' : <span className="tag wait">Closed</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...data} go={setPage} />
      {open === 'new' && (
        <Modal title="Add admin" close={() => setOpen(undefined)}>
          <RecordForm
            panels={[
              {
                fields: [
                  { type: 'text', name: 'name', label: 'Name' },
                  { type: 'text', name: 'email', label: 'Email' },
                  { type: 'text', name: 'phone', label: 'Mobile number (optional)' },
                  PASSWORD,
                ],
              },
            ]}
            schema={zAdminIn}
            initial={{}}
            isNew
            save={(body) => addAdmin({ body })}
            done={done}
          />
        </Modal>
      )}
      {open && open !== 'new' && (
        <Modal title={open.name ?? open.email ?? open.phone ?? 'Person'} close={() => setOpen(undefined)}>
          <RecordForm
            panels={[
              {
                fields: [
                  { type: 'text', name: 'name', label: 'Name' },
                  { type: 'select', name: 'role', label: 'Role', options: ROLES, when: () => !own },
                  { type: 'toggle', name: 'isActive', label: 'May sign in', when: () => !own },
                  { ...PASSWORD, must: false, label: 'New password', hint: '12 characters or more. Leave empty to keep the old one.' },
                ],
              },
            ]}
            schema={zUserPatch}
            initial={{ name: open.name, role: open.role, isActive: open.isActive }}
            shape={(v: Values) =>
              Object.fromEntries(Object.entries(own ? { ...v, role: null, isActive: null } : v).filter(([, x]) => x !== null))
            }
            save={(body) => editUser({ path: { id: open.id }, body })}
            done={done}
          />
        </Modal>
      )}
    </>
  );
}
