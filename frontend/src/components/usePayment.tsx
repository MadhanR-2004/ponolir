'use client';
import { useEffect, useRef, useState } from 'react';
import { checkOrder, orderPaid, payOrder, pretendPayment } from '@/api/sdk.gen';
import type { PayOut } from '@/api/types.gen';
import { loadCart } from '@/lib/cart';
import { errorsFrom } from '@/lib/forms';
import { rupees } from '@/lib/format';

interface RazorpayAnswer {
  razorpay_payment_id: string;
  razorpay_signature: string;
}
type RazorpayWindow = new (options: Record<string, unknown>) => { open: () => void };
declare global {
  interface Window {
    Razorpay?: RazorpayWindow;
  }
}

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

/** Razorpay asks for its script to come from its own address. It is loaded only when somebody pays. */
function loadRazorpay(): Promise<RazorpayWindow> {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve(window.Razorpay);
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('no Razorpay')));
    script.onerror = () => {
      script.remove(); // so that the next try loads it again
      reject(new Error('blocked'));
    };
    document.head.append(script);
  });
}

/** Opens the payment window for an order. `done` is called when the window closes: true when the customer paid.
 *  Whether the money really arrived is decided by the API, never here. */
export function usePayment(done: (number: string, paid: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [pretend, setPretend] = useState<{ number: string; window: PayOut }>();

  async function finish(number: string, proof?: { gatewayOrderId: string; paymentId: string; signature: string }) {
    setPretend(undefined);
    try {
      const path = { number };
      if (proof) await orderPaid({ path, body: proof });
      else await checkOrder({ path });
      await loadCart();
    } catch {
      // the order page asks again
    }
    setBusy(false);
    done(number, !!proof);
  }

  async function pay(number: string) {
    setBusy(true);
    setProblem('');
    const stop = (text: string) => {
      setProblem(text);
      setBusy(false);
    };
    try {
      const { data: w, error } = await payOrder({ path: { number } });
      if (!w) return stop(Object.values(errorsFrom(error))[0] ?? '');
      if (w.gateway === 'test') return setPretend({ number, window: w });
      const Razorpay = await loadRazorpay().catch(() => undefined);
      if (!Razorpay) return stop('The payment window could not open. Check your connection or ad blocker, and try again.');
      new Razorpay({
        key: w.publicKey,
        order_id: w.gatewayOrderId,
        amount: w.amountPaise,
        currency: 'INR',
        name: 'Ponolir',
        description: `Order ${number}`,
        prefill: { name: w.name, email: w.email ?? undefined, contact: w.phone },
        timeout: w.secondsLeft,
        theme: { color: '#3a3137' },
        modal: { confirm_close: true, ondismiss: () => void finish(number) },
        handler: (r: RazorpayAnswer) =>
          void finish(number, {
            gatewayOrderId: w.gatewayOrderId,
            paymentId: r.razorpay_payment_id,
            signature: r.razorpay_signature,
          }),
      }).open();
    } catch {
      stop(errorsFrom(undefined)[''] ?? '');
    }
  }

  const dialog = pretend && (
    <Pretend
      window={pretend.window}
      close={() => void finish(pretend.number)}
      choose={async (accept) => {
        const { data } = await pretendPayment({ body: { gatewayOrderId: pretend.window.gatewayOrderId, accept } });
        await finish(pretend.number, accept ? data : undefined);
      }}
    />
  );
  return { pay, busy, problem, dialog };
}

/** Stands in for the real payment window on a developer's computer. */
function Pretend({ window: w, close, choose }: { window: PayOut; close: () => void; choose: (accept: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => box.current?.showModal(), []);
  const press = (accept: boolean) => () => {
    setBusy(true);
    choose(accept);
  };
  return (
    <dialog
      ref={box}
      className="modal"
      aria-labelledby="pretend-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <button className="close" aria-label="Close" disabled={busy} onClick={close}>
        ×
      </button>
      <h2 id="pretend-title">Test payment</h2>
      <p className="about">
        No real money. This window is only here until the Razorpay keys are set. The amount is {rupees(w.amountPaise)}.
      </p>
      <div className="form">
        <button className="btn wide" disabled={busy} onClick={press(true)}>
          Pay
        </button>
        <button className="btn outline wide" disabled={busy} onClick={press(false)}>
          Let the payment fail
        </button>
      </div>
    </dialog>
  );
}
