'use client';
import { useEffect, useState } from 'react';
import { addresses, deleteAddress, editAddress } from '@/api/sdk.gen';
import type { AddressOut } from '@/api/types.gen';
import { useSignedIn } from '@/lib/session';
import { AddressForm, AddressLines } from './AddressForm';

export function Addresses() {
  const user = useSignedIn('/account/addresses');
  const [all, setAll] = useState<AddressOut[]>();
  const [open, setOpen] = useState<string>(); // the address being changed, or "new"
  const [problem, setProblem] = useState('');
  const load = async () => {
    setOpen(undefined);
    const { data } = await addresses();
    if (data) setAll(data);
    setProblem(data ? '' : 'Your addresses could not be loaded. Please refresh the page.');
  };
  const id = user?.id;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once somebody is signed in
    if (id) void load();
  }, [id]);
  const run = async (call: Promise<{ error?: unknown }>) => {
    const { error } = await call;
    if (error === undefined) await load();
    else setProblem('That did not work. Please try again.');
  };

  if (!all) return problem ? <p role="alert">{problem}</p> : <p role="status">Loading your addresses</p>;
  return (
    <>
      {problem && <p role="alert">{problem}</p>}
      {all.length === 0 && open !== 'new' && <p className="about">No address saved yet.</p>}
      <ul className="address-list">
        {all.map((a) => (
          <li key={a.id}>
            {open === a.id ? (
              <AddressForm address={a} done={load} cancel={() => setOpen(undefined)} />
            ) : (
              <>
                <div>
                  {a.isDefault && <div className="label">Used first</div>}
                  <AddressLines a={a} />
                </div>
                <div className="under">
                  <button className="link-button" onClick={() => setOpen(a.id)}>
                    Change
                  </button>
                  {!a.isDefault && (
                    <button className="link-button" onClick={() => run(editAddress({ path: { id: a.id }, body: { isDefault: true } }))}>
                      Use this first
                    </button>
                  )}
                  <button className="link-button" onClick={() => run(deleteAddress({ path: { id: a.id } }))}>
                    Remove
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {open === 'new' ? (
        <AddressForm done={load} cancel={() => setOpen(undefined)} />
      ) : (
        <button className="btn outline" onClick={() => setOpen('new')}>
          Add an address
        </button>
      )}
    </>
  );
}
