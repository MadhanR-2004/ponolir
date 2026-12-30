'use client';
import { addAddress, editAddress } from '@/api/sdk.gen';
import type { AddressOut } from '@/api/types.gen';
import { zAddressIn, zIndianState } from '@/api/zod.gen';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/useForm';
import { Field } from './Field';
import { StarNote } from './Star';

const STATES = [{ value: '', label: 'Choose' }, ...zIndianState.options.map((s) => ({ value: s, label: s }))];

interface Props {
  address?: AddressOut;
  done: (saved: AddressOut) => void;
  cancel?: () => void;
  label?: string;
}

/** Adds an address, or changes `address`. */
export function AddressForm({ address: a, done, cancel, label = 'Save address' }: Props) {
  const user = useSession();
  const { form, errors, busy } = useForm({
    schema: zAddressIn,
    read: (f) => ({ ...Object.fromEntries(f), line2: f.get('line2') || null, isDefault: a?.isDefault ?? false }),
    send: (body) => (a ? editAddress({ path: { id: a.id }, body }) : addAddress({ body })),
    done: (saved) => saved && done(saved),
  });
  return (
    <form className="form" {...form}>
      <StarNote />
      <div className="two">
        <Field name="name" required label="Full name" autoComplete="name" defaultValue={a?.name ?? user?.name ?? ''} error={errors.name} />
        <Field name="phone" required type="tel" label="Mobile number" autoComplete="tel" defaultValue={a?.phone ?? user?.phone ?? ''} error={errors.phone} />
      </div>
      <Field name="line1" required label="House number and street" autoComplete="address-line1" defaultValue={a?.line1 ?? ''} error={errors.line1} />
      <Field name="line2" label="Area or landmark (optional)" autoComplete="address-line2" defaultValue={a?.line2 ?? ''} error={errors.line2} />
      <div className="two">
        <Field
          name="pincode"
          required
          label="Pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          defaultValue={a?.pincode ?? ''}
          error={errors.pincode && 'Enter a 6-digit pincode'}
        />
        <Field name="city" required label="City" autoComplete="address-level2" defaultValue={a?.city ?? ''} error={errors.city} />
      </div>
      <Field as="select" name="state" required label="State" options={STATES} defaultValue={a?.state ?? ''} error={errors.state} />
      {errors[''] && (
        <p className="wrong" role="alert">
          {errors['']}
        </p>
      )}
      <div className="under">
        <button className="btn outline" disabled={busy}>
          {busy ? 'Saving' : label}
        </button>
        {cancel && (
          <button type="button" className="link-button" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function AddressLines({ a }: { a: Omit<AddressOut, 'id' | 'isDefault'> }) {
  return (
    <>
      <strong>{a.name}</strong>
      <br />
      {a.line1}
      <br />
      {a.line2 && (
        <>
          {a.line2}
          <br />
        </>
      )}
      {a.city} {a.pincode}, {a.state}
      <br />
      {a.phone}
    </>
  );
}
