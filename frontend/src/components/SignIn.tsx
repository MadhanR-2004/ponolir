'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { codeLogin, passwordLogin, sendCode, setPassword } from '@/api/sdk.gen';
import type { UserOut } from '@/api/types.gen';
import { zCodeLogin, zCodeRequest, zPasswordLogin, zPasswordSet } from '@/api/zod.gen';
import { errorsFrom } from '@/lib/forms';
import { signedIn } from '@/lib/session';
import { useForm } from '@/lib/useForm';
import { Field } from './Field';

type Step = { name: 'code' | 'password' } | { name: 'enter'; to: string } | { name: 'reset' } | { name: 'new'; to: string };

/** Sign in with a code sent to a phone or email, or with an email and password.
 *  Afterwards it calls `done`, or without it opens `next`. */
export function SignIn({ next, done }: { next?: string; done?: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: 'code' });
  const finish = async (user?: UserOut) => {
    if (!user) return;
    await signedIn(user);
    if (done) return done();
    router.replace(next ?? (user.role === 'admin' ? '/admin' : '/account'));
  };
  const choose = (name: 'code' | 'password') => () => setStep({ name });

  if (step.name === 'enter') return <EnterCode to={step.to} done={finish} back={choose('code')} />;
  if (step.name === 'new') return <NewPassword to={step.to} done={finish} back={choose('password')} />;
  if (step.name === 'reset') return <AskCode reset done={(to) => setStep({ name: 'new', to })} back={choose('password')} />;
  return (
    <>
      <div className="tabs">
        <button aria-pressed={step.name === 'code'} onClick={choose('code')}>
          With a code
        </button>
        <button aria-pressed={step.name === 'password'} onClick={choose('password')}>
          With a password
        </button>
      </div>
      {step.name === 'code' ? (
        <AskCode done={(to) => setStep({ name: 'enter', to })} />
      ) : (
        <WithPassword done={finish} reset={() => setStep({ name: 'reset' })} />
      )}
    </>
  );
}

function General({ text }: { text?: string }) {
  return text ? (
    <p className="wrong" role="alert">
      {text}
    </p>
  ) : null;
}

function AskCode({ reset, done, back }: { reset?: boolean; done: (to: string) => void; back?: () => void }) {
  const { form, errors, busy } = useForm({
    schema: zCodeRequest,
    read: (f) => ({ contact: f.get('contact'), purpose: reset ? 'password_reset' : 'login' }),
    send: (body) => sendCode({ body }),
    done: (_, body) => done(body.contact),
  });
  return (
    <form className="form" {...form}>
      {reset && <p>We will send a code to your email. Use it to choose a password, for a new or an existing account.</p>}
      <Field
        name="contact"
        required
        label={reset ? 'Email' : 'Mobile number or email'}
        type={reset ? 'email' : 'text'}
        autoComplete={reset ? 'email' : 'username'}
        error={errors.contact}
      />
      <General text={errors['']} />
      <button className="btn wide" disabled={busy}>
        {busy ? 'Sending' : 'Send me a code'}
      </button>
      {back && (
        <div className="under">
          <button type="button" className="link-button" onClick={back}>
            Back
          </button>
        </div>
      )}
      {!reset && <p className="field hint">New here? This also makes your account.</p>}
    </form>
  );
}

function Again({ to, reset }: { to: string; reset?: boolean }) {
  const [text, setText] = useState('');
  return (
    <>
      <button
        type="button"
        className="link-button"
        onClick={async () => {
          const { error } = await sendCode({ body: { contact: to, purpose: reset ? 'password_reset' : 'login' } });
          setText(error === undefined ? 'A new code is on its way.' : (Object.values(errorsFrom(error))[0] ?? ''));
        }}
      >
        Send a new code
      </button>
      <span role="status">{text}</span>
    </>
  );
}

const CODE = { name: 'code', label: '6-digit code', inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: 6 } as const;

function EnterCode({ to, done, back }: { to: string; done: (u?: UserOut) => void; back: () => void }) {
  const { form, errors, busy } = useForm({
    schema: zCodeLogin,
    read: (f) => ({ contact: to, code: f.get('code') }),
    send: (body) => codeLogin({ body }),
    done,
  });
  return (
    <form className="form" {...form}>
      <p>We sent a code to {to}. It works for 5 minutes.</p>
      <Field {...CODE} required autoFocus error={errors.code} />
      <General text={errors['']} />
      <button className="btn wide" disabled={busy}>
        Sign in
      </button>
      <div className="under">
        <Again to={to} />
        <button type="button" className="link-button" onClick={back}>
          Use another number or email
        </button>
      </div>
    </form>
  );
}

function WithPassword({ done, reset }: { done: (u?: UserOut) => void; reset: () => void }) {
  const { form, errors, busy } = useForm({
    schema: zPasswordLogin,
    send: (body) => passwordLogin({ body }),
    done,
  });
  return (
    <form className="form" {...form}>
      <Field name="email" required type="email" label="Email" autoComplete="username" error={errors.email} />
      <Field name="password" required type="password" label="Password" autoComplete="current-password" error={errors.password} />
      <General text={errors['']} />
      <button className="btn wide" disabled={busy}>
        Sign in
      </button>
      <div className="under">
        <button type="button" className="link-button" onClick={reset}>
          Create or reset a password
        </button>
      </div>
    </form>
  );
}

function NewPassword({ to, done, back }: { to: string; done: (u?: UserOut) => void; back: () => void }) {
  const { form, errors, busy } = useForm({
    schema: zPasswordSet,
    read: (f) => ({ ...Object.fromEntries(f), email: to }),
    send: (body) => setPassword({ body }),
    done,
  });
  return (
    <form className="form" {...form}>
      <p>We sent a code to {to}. It works for 5 minutes.</p>
      <Field {...CODE} required autoFocus error={errors.code} />
      <Field name="name" label="Your name (optional)" autoComplete="name" error={errors.name} />
      <Field
        name="password"
        required
        type="password"
        label="New password"
        autoComplete="new-password"
        hint="10 characters or more"
        error={errors.password}
      />
      <General text={errors[''] ?? errors.email} />
      <button className="btn wide" disabled={busy}>
        Save and sign in
      </button>
      <div className="under">
        <Again to={to} reset />
        <button type="button" className="link-button" onClick={back}>
          Back
        </button>
      </div>
    </form>
  );
}
