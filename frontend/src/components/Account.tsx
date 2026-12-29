'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { editMe, sendCode, setContact } from '@/api/sdk.gen';
import type { UserOut } from '@/api/types.gen';
import { zCodeLogin, zCodeRequest, zProfilePatch } from '@/api/zod.gen';
import { signOut, signedIn, useSession } from '@/lib/session';
import { useForm } from '@/lib/useForm';
import { Field } from './Field';

export function Account() {
  const user = useSession();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (user === null) router.replace('/sign-in');
  }, [user, router]);
  if (!user) return <p role="status">Loading your account</p>;
  return (
    <>
      <Name user={user} />
      <h2>Sign-in details</h2>
      <div className="form">
        <Contact kind="phone" value={user.phone} />
        {user.role === 'admin' ? <Shown name="Email" value={user.email} /> : <Contact kind="email" value={user.email} />}
      </div>
      <h2>More</h2>
      <div className="under">
        <Link href="/wishlist">Your wishlist</Link>
        {user.role === 'admin' && <Link href="/admin">Admin</Link>}
        <button className="link-button" onClick={async () => setFailed(!(await signOut()))}>
          Sign out
        </button>
      </div>
      {failed && <p role="alert">You could not be signed out. Please try again.</p>}
    </>
  );
}

function Name({ user }: { user: UserOut }) {
  const [saved, setSaved] = useState(false);
  const { form, errors, busy } = useForm({
    schema: zProfilePatch,
    send: (body) => editMe({ body: { name: body.name ?? null } }),
    done: (data) => {
      if (data) void signedIn(data);
      setSaved(true);
    },
  });
  return (
    <form className="form" {...form} onChange={() => setSaved(false)}>
      <Field name="name" label="Your name" autoComplete="name" defaultValue={user.name ?? ''} error={errors.name ?? errors['']} />
      <div>
        <button className="btn outline" disabled={busy}>
          {saved ? 'Saved' : 'Save name'}
        </button>
      </div>
    </form>
  );
}

function Shown({ name, value }: { name: string; value: string | null }) {
  return (
    <div className="field">
      <span className="name">{name}</span>
      <span>{value ?? 'Not added'}</span>
    </div>
  );
}

function Contact({ kind, value }: { kind: 'phone' | 'email'; value: string | null }) {
  const name = kind === 'phone' ? 'Mobile number' : 'Email';
  const [step, setStep] = useState<'shown' | 'ask' | { to: string }>('shown');
  const ask = useForm({
    schema: zCodeRequest,
    send: (body) => sendCode({ body }),
    done: (_, body) => setStep({ to: body.contact }),
  });
  const enter = useForm({
    schema: zCodeLogin,
    read: (f) => ({ contact: typeof step === 'object' ? step.to : '', code: f.get('code') }),
    send: (body) => setContact({ body }),
    done: (data) => {
      if (data) void signedIn(data);
      setStep('shown');
    },
  });
  if (step === 'shown')
    return (
      <div className="field">
        <span className="name">{name}</span>
        <span className="under">
          <span>{value ?? 'Not added'}</span>
          <button className="link-button" onClick={() => setStep('ask')}>
            {value ? 'Change' : 'Add'}
            <span className="hidden-text"> {name}</span>
          </button>
        </span>
      </div>
    );
  if (step === 'ask')
    return (
      <form className="form" key="ask" {...ask.form}>
        <Field name="contact" type={kind === 'phone' ? 'tel' : 'email'} label={`New ${name.toLowerCase()}`} autoFocus error={ask.errors.contact ?? ask.errors['']} />
        <div className="under">
          <button className="link-button" disabled={ask.busy}>
            Send me a code
          </button>
          <button type="button" className="link-button" onClick={() => setStep('shown')}>
            Cancel
          </button>
        </div>
      </form>
    );
  return (
    <form className="form" key="enter" {...enter.form}>
      <Field
        name="code"
        label={`6-digit code sent to ${step.to}`}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        error={enter.errors.code ?? enter.errors.contact ?? enter.errors['']}
      />
      <div className="under">
        <button className="link-button" disabled={enter.busy}>
          Save
        </button>
        <button type="button" className="link-button" onClick={() => setStep('shown')}>
          Cancel
        </button>
      </div>
    </form>
  );
}
