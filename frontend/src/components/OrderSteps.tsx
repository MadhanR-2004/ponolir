import type { OrderStatus } from '@/api/types.gen';
import { dateOf } from '@/lib/orders';

const PATH = ['confirmed', 'packed', 'shipped', 'delivered'] as const;

interface Props {
  status: OrderStatus;
  /** What each step is called for the person reading it */
  names: Record<OrderStatus, string>;
  /** When each step was reached */
  steps?: { status: OrderStatus; createdAt: string }[];
}

/** The way of an order, from paid to delivered. Nothing for an order that is not paid, or cancelled. */
export function OrderSteps({ status, names, steps = [] }: Props) {
  const now = PATH.indexOf(status as (typeof PATH)[number]);
  if (now < 0) return null;
  return (
    <ol className={`steps ${steps.length ? '' : 'small'}`}>
      {PATH.map((step, i) => {
        const at = steps.find((s) => s.status === step)?.createdAt;
        return (
          <li key={step} className={i <= now ? 'done' : ''} aria-current={i === now ? 'step' : undefined}>
            <strong>{names[step]}</strong>
            {i <= now && at && <span>{dateOf(at)}</span>}
            {i > now && <span className="hidden-text">, not yet</span>}
          </li>
        );
      })}
    </ol>
  );
}
