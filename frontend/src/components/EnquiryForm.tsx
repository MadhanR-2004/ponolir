'use client';
import Link from 'next/link';
import { useState } from 'react';
import { send } from '@/api/sdk.gen';
import type { EnquiryKind } from '@/api/types.gen';
import { zEnquiryIn } from '@/api/zod.gen';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/useForm';
import { Field } from './Field';
import { Star, StarNote } from './Star';

interface Props {
  kind: EnquiryKind;
  /** Already written in the message box */
  message?: string;
}

const day = (add: number) => {
  const d = new Date(Date.now() + add * 86_400_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** One form for a call and for a message. */
export function EnquiryForm({ kind, message }: Props) {
  const user = useSession();
  const [number, setNumber] = useState<number>();
  const { form, errors, busy } = useForm({
    schema: zEnquiryIn,
    read: (f) => {
      const at = String(f.get('preferredAt') ?? '');
      return {
        ...Object.fromEntries(f),
        kind,
        consent: f.get('consent') === 'on',
        preferredAt: at ? new Date(at).toISOString() : undefined,
      };
    },
    send: (body) => send({ body }),
    done: (data) => setNumber(data?.referenceNo),
  });

  if (number !== undefined)
    return (
      <div className="notice" role="status">
        Thank you. We have your message and will contact you soon. Your reference number is {number}.
      </div>
    );
  const other = Object.entries(errors).filter(([k]) => ['', 'kind'].includes(k));
  return (
    <form className="form" key={user?.id} {...form}>
      <StarNote />
      <Field name="name" required label="Your name" autoComplete="name" defaultValue={user?.name ?? ''} error={errors.name} />
      <div className="two">
        <Field
          name="phone"
          required={kind === 'call'}
          type="tel"
          label="Mobile number"
          autoComplete="tel"
          defaultValue={user?.phone ?? ''}
          error={errors.phone}
        />
        <Field
          name="email"
          hint={kind === 'call' ? undefined : 'Fill in the mobile number, the email or both'}
          type="email"
          label={kind === 'call' ? 'Email (optional)' : 'Email'}
          autoComplete="email"
          defaultValue={user?.email ?? ''}
          error={errors.email}
        />
      </div>
      {kind === 'call' && (
        <Field
          name="preferredAt"
          type="datetime-local"
          label="Best time to call (optional)"
          min={day(0)}
          max={day(89)}
          error={errors.preferredAt}
          suppressHydrationWarning
        />
      )}
      <Field
        as="textarea"
        name="message"
        label="Message (optional)"
        maxLength={2000}
        defaultValue={message}
        error={errors.message}
      />
      <div>
        <label className="tick">
          <input type="checkbox" name="consent" aria-required aria-invalid={!!errors.consent} />
          <span>
            You may use these details to answer me. See our{' '}
            <Link href="/pages/privacy" className="underlined" target="_blank">
              privacy page
            </Link>
            .<Star />
          </span>
        </label>
        {errors.consent && <span className="wrong">Please tick this so we may contact you</span>}
      </div>
      {other.map(([k, message]) => (
        <p key={k} className="wrong" role="alert">
          {message}
        </p>
      ))}
      <button className="btn wide" disabled={busy}>
        {busy ? 'Sending' : kind === 'call' ? 'Book the call' : 'Send message'}
      </button>
    </form>
  );
}
