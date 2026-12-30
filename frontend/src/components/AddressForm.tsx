'use client';
import { useRef, useState } from 'react';
import { addAddress, editAddress, findPincode, pincodesNear } from '@/api/sdk.gen';
import type { AddressOut } from '@/api/types.gen';
import { zAddressIn, zIndianState } from '@/api/zod.gen';
import { NOT_FOUND, whereAmI } from '@/lib/position';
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

/** The pincode, city and state. A pincode or the customer's position fills them in, and each can still be changed. */
function usePlace(a?: AddressOut) {
  const [pincode, showPincode] = useState(a?.pincode ?? '');
  const [city, showCity] = useState(a?.city ?? '');
  const [state, setState] = useState<string>(a?.state ?? '');
  const [unknown, setUnknown] = useState(false);
  const [looking, setLooking] = useState(false);
  const [news, setNews] = useState('');
  const [nearby, setNearby] = useState<string[]>([]);
  const wanted = useRef(pincode); // an answer for an older pincode is ignored
  const typedCity = useRef(false); // "Tambaram" stays when the pincode says Chennai

  async function setPincode(typed: string) {
    const next = typed.replace(/\D/g, '').slice(0, 6);
    showPincode(next);
    if (next === wanted.current) return;
    wanted.current = next;
    setUnknown(false);
    if (next.length < 6) return;
    const found = await findPincode({ path: { pincode: next } }).catch(() => undefined);
    if (wanted.current !== next) return;
    setUnknown(found?.response?.status === 404 || found?.response?.status === 400);
    if (!found?.data) return;
    if (!typedCity.current) showCity(found.data.city);
    setState(found.data.state);
  }

  async function locate() {
    setLooking(true);
    setNews('');
    setNearby([]);
    const before = wanted.current;
    try {
      const { data, response } = await pincodesNear({ body: await whereAmI() });
      if (!data) throw new Error(response?.status === 404 ? 'We deliver only in India. Please type the address' : '');
      if (wanted.current !== before) return; // a pincode typed in the meantime is surer
      typedCity.current = false;
      showCity(data.city);
      setState(data.state);
      setNearby(data.pincodes);
      if (!data.pincodes.includes(before)) {
        wanted.current = '';
        showPincode('');
        setUnknown(false);
      }
      setNews(`You are in ${data.city}, ${data.state}. Choose your pincode, or type it below.`);
    } catch (e) {
      setNews((e instanceof Error && e.message) || NOT_FOUND);
    } finally {
      setLooking(false);
    }
  }

  function setCity(typed: string) {
    typedCity.current = !!typed.trim();
    showCity(typed);
  }
  return { pincode, setPincode, city, setCity, state, setState, unknown, looking, news, nearby, locate };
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
  const place = usePlace(a);
  return (
    <form className="form" {...form}>
      <StarNote />
      <div className="two">
        <Field name="name" required label="Full name" autoComplete="name" defaultValue={a?.name ?? user?.name ?? ''} error={errors.name} />
        <Field name="phone" required type="tel" label="Mobile number" autoComplete="tel" defaultValue={a?.phone ?? user?.phone ?? ''} error={errors.phone} />
      </div>
      <Field name="line1" required label="House number and street" autoComplete="address-line1" defaultValue={a?.line1 ?? ''} error={errors.line1} />
      <Field name="line2" label="Area or landmark (optional)" autoComplete="address-line2" defaultValue={a?.line2 ?? ''} error={errors.line2} />
      <div className="find-place">
        <button type="button" className="link-button" onClick={place.locate} disabled={place.looking}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <circle cx="8" cy="8" r="4.5" />
            <path d="M8 .5v3M8 12.5v3M.5 8h3M12.5 8h3" />
          </svg>
          {place.looking ? 'Finding your location' : 'Use my location'}
        </button>
        <p role="status">{place.news}</p>
        {place.nearby.length > 0 && (
          <div className="pincodes" role="group" aria-label="Pincodes near you">
            {place.nearby.map((p) => (
              <button key={p} type="button" aria-pressed={p === place.pincode} onClick={() => place.setPincode(p)}>
                {p}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="two">
        <Field
          name="pincode"
          required
          label="Pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          value={place.pincode}
          onChange={(e) => place.setPincode(e.target.value)}
          hint={place.unknown ? 'We do not know this pincode. Please check it' : 'Fills in the city and state'}
          error={errors.pincode && 'Enter a 6-digit pincode'}
        />
        <Field
          name="city"
          required
          label="City or district"
          autoComplete="address-level2"
          value={place.city}
          onChange={(e) => place.setCity(e.target.value)}
          error={errors.city}
        />
      </div>
      <Field as="select" name="state" required label="State" options={STATES} value={place.state} onChange={place.setState} error={errors.state} />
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
