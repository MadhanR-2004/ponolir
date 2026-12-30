import type { OrderStatus, RefundStatus } from '@/api/types.gen';

/** What a customer reads. The admin has other words, because there each status is work to do. */
export const ORDER_STATUS: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'On its way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const REFUND_STATUS: Record<RefundStatus, string> = {
  pending: 'on its way to you',
  processed: 'sent to you',
  failed: 'not sent yet, we are looking into it',
};

const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const dateOf = (iso: string) => day.format(new Date(iso));
