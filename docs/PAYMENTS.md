# Set up online payment

Customers pay with Razorpay: UPI, cards, net banking and wallets. Card and UPI details never reach our server. The settings are in `backend/.env`.

| `PONOLIR_PAYMENT_PROVIDER` | What happens |
|---|---|
| empty | On your own computer: a pretend payment window, no real money. On a real server: nobody can pay |
| `test` | The same pretend window. Refused on a real server |
| `razorpay` | Real Razorpay, in test mode or live mode. The keys decide which |

## Try Razorpay without real money

1. Make an account at https://dashboard.razorpay.com and switch the dashboard to **Test Mode**. Test mode needs no company documents.
2. In the account settings, find **API Keys** and make a key. Copy the **Key Id** (it starts with `rzp_test_`) and the **Key Secret**. The secret is shown only once.
3. Fill in `backend/.env`, then restart the backend:

   ```
   PONOLIR_PAYMENT_PROVIDER=razorpay
   PONOLIR_RAZORPAY_KEY_ID=rzp_test_...
   PONOLIR_RAZORPAY_KEY_SECRET=...
   ```

4. Give a product a price and stock, and buy it in the shop. Razorpay's documentation lists test values, for example the UPI address `success@razorpay` for a payment that works and `failure@razorpay` for one that fails.

Never put the secret in the website's code, in git or in a chat.

## Take real money

1. The owner of the shop completes Razorpay's checks (KYC) with the company and bank documents. The money goes to that bank account.
2. Publish the pages Privacy, Terms, Shipping, Contact, and Cancellation and refunds. Razorpay may look at them.
3. In the dashboard's payment capture settings, keep **automatic capture** on. An order is confirmed only when the money is captured.
4. Switch the dashboard to **Live Mode**, make a live key, and put it in the server's settings.
5. Add a webhook in the dashboard. It tells the shop about a payment even when the customer's browser was closed.

   | Field | Value |
   |---|---|
   | URL | `https://your-website/api/v1/payments/webhook` |
   | Secret | A long random value that you make yourself |
   | Events | `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed` |

   Put the same secret in `PONOLIR_RAZORPAY_WEBHOOK_SECRET`. A real server does not start without it.
6. Buy one cheap piece yourself, then cancel the order in the admin screens and check that the refund arrives.

Razorpay cannot send webhooks to `localhost`. On your own computer the shop asks Razorpay itself, so buying works, but a refund can stay on "On its way".

## Good to know

- An order that is not paid within 30 minutes is cancelled, and its pieces are for sale again. Change this with `PONOLIR_UNPAID_ORDER_MINUTES` (10 to 1440).
- If money arrives after that, the order is confirmed when the pieces are still there. Otherwise the money goes back by itself.
- Make refunds in the shop's admin screens, not in the Razorpay dashboard. The shop does not see refunds made there.
- A refund that Razorpay refuses, for example because the balance is too low, is shown as "Refused, try again" on the order.
- Shipping cost, GST rate, HSN code and GST number are in the admin screens under Settings. Get the last three from the accountant.
- Razorpay sets a highest amount for one payment on each account. Ask Razorpay to raise it before you sell more expensive pieces.
