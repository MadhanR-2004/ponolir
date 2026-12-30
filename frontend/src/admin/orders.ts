import type { OrderStatus, PaymentStatus, RefundStatus } from '@/api/types.gen';

/** For the admin each status is work to do. Customers read other words: see lib/orders.ts. */
export const STATUS: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  confirmed: 'To pack',
  packed: 'To send',
  shipped: 'On its way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
export const PAYMENT: Record<PaymentStatus, string> = { created: 'Not paid', captured: 'Paid', failed: 'Failed' };
export const REFUND: Record<RefundStatus, string> = { pending: 'On its way', processed: 'Done', failed: 'Refused, try again' };
export const tagFor = (s: OrderStatus) => (s === 'delivered' ? 'good' : s === 'confirmed' || s === 'packed' ? 'wait' : '');
/** On the way of an order a step is something done, not work to do. */
export const DONE: Record<OrderStatus, string> = { ...STATUS, confirmed: 'Paid', packed: 'Packed', shipped: 'Sent' };
