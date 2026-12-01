# Phase 2B report: real Razorpay Test Mode payment reconciliation

Read-only check. Only authenticated GET requests to Razorpay (Test Mode key, `rzp_test_`) and local D1 SELECT queries were run. Nothing was captured, refunded, cancelled, updated, created or sent. Credentials were loaded in-process from `workers/commerce-api/.dev.vars` and never printed. Customer email and the callback signature were not read into this report.

## Local order (D1, local)

| Field | Value |
|---|---|
| Order reference | `PHX-R1HD35DZZSFDEBB70YYT` (24 chars) |
| Product | `ssc-2027` |
| Amount / currency | 9900 paise / INR |
| Order status | `pending` |
| Razorpay order ID | `order_U4ojKb5zU0JZuf` |
| `paid_at` | null |
| Created | 2026-11-26T13:16:53.576Z |

Local payment row: `pay_U4opHO2JxDjbuk`, same Razorpay order ID, 9900 INR, status `callback_received`, `signature_verified = 0`, method null, `captured_at` null, no error code. Table counts: 1 order, 1 payment, 0 download tokens.

## Gateway order (Razorpay Test Mode)

| Field | Value |
|---|---|
| Order ID | `order_U4ojKb5zU0JZuf` |
| Receipt | `PHX-R1HD35DZZSFDEBB70YYT` |
| Amount / currency | 9900 / INR |
| Status | `paid` |
| Amount paid / due | 9900 / 0 |
| Attempts | 1 |
| Created | 2026-11-26T13:16:52Z |

Payments listed under the order: 1 (`pay_U4opHO2JxDjbuk`, captured).

## Gateway payment

| Field | Value |
|---|---|
| Payment ID | `pay_U4opHO2JxDjbuk` |
| Razorpay order ID | `order_U4ojKb5zU0JZuf` |
| Amount / currency | 9900 / INR |
| Status | `captured` |
| Captured flag | true |
| Method | card |
| Created | 2026-11-26T13:22:31Z |
| Amount refunded | 0 |
| Error details | none |

## Reconciliation

| Check | Result |
|---|---|
| Payment ID matches | Yes |
| Razorpay order ID matches (local order, local payment, gateway order, gateway payment) | Yes |
| Amount is exactly 9900 paise | Yes, local and gateway |
| Currency is INR | Yes, local and gateway |
| Payment belongs to the same order | Yes, `order_id` on the payment and the order's payment list agree |
| Gateway receipt corresponds to local order reference | Yes, exact ordinal string match |

### Letter O versus digit 0

Local `order_reference` hex: `5048582D523148443335445A5A5346444542423730595954`.
Gateway `receipt` hex: identical, byte for byte.
The ninth-from-last character is `30`, the digit 0. The letter O would be `4F`, and `4F` does not occur in either value. The local and gateway values are the same string, so there is no data discrepancy. The "O" seen in the browser was not reproduced here. I did not see the browser, so the cause (likely a font that renders 0 like O) is an inference. If you copied the reference from the browser, check that copy against the digit-0 form above.

## Actual gateway result

- Payment: `captured`. It is not merely `authorized` and it did not fail.
- Order: `paid`, with amount paid equal to amount due 0.

## Discrepancies (local state lags the gateway)

1. Local order is `pending` while the gateway order is `paid`.
2. Local payment is `callback_received` while the gateway payment is `captured`.
3. `signature_verified = 0`: the local record shows the callback signature was not verified, so the capture was not confirmed through the app's own verification.
4. Local `method` and `captured_at` are empty, while the gateway reports `card`.

Per the read-only restriction, none of these were changed. Phase 2B leaves `POST /v1/webhooks/razorpay` returning 501 (see `PHIXL_COMMERCE_ARCHITECTURE.md`), so nothing currently reconciles the gateway result into D1. Only the owner's Test Mode payment was checked, so this applies to one transaction.

## Is the Phase 2B real gateway integration verified?

Partly.

- Verified: order creation against the real Razorpay Test Mode API (amount, currency, receipt and order ID all correct), checkout completed with a real payment ID, and the callback was recorded locally against the correct order and payment.
- Not verified: signature verification of the callback (`signature_verified = 0`) and the transition to a paid local state. The gateway says paid and captured, but the app has not confirmed it.

Do not treat the order as paid, and do not issue download tokens or fulfilment emails, until signature verification (or the webhook) updates local state. Whether the zero value is a bug or the intended pre-Phase-3 behavior is not determined by this read-only check. The callback handler would need to be inspected.
