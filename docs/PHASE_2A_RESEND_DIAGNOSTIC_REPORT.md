# Phase 2A Resend diagnostic report

Symptom reported: `POST /v1/email/send-otp` returns HTTP 502 `email_delivery_failed`. The Worker log says `Resend request failed or timed out`.

**Status: root cause of the 502 found and fixed. Email delivery is NOT confirmed.** No real email has been sent or received. The next unknowns (sender-domain verification and key permissions) cannot be checked until a test send is made to the owner's inbox.

## 1. Precise failure cause

The failure was a bug in my `ResendProvider`, not a network, DNS, key or timeout problem.

Evidence:

| Check | Result |
|---|---|
| DNS for `api.resend.com` | Resolves (A, AAAA, CNAME) |
| TCP 443 | Connects |
| HTTPS from curl, no key | `401 {"name":"missing_api_key"}` in about 1 s. Resend is reachable |
| HTTPS from Node `fetch`, no key | Same 401 in 623 ms |
| Proxy variables | None set |
| Key in `.dev.vars` | Present, 36 characters, starts with `re_` (value not printed). Resend accepted it as valid for the send-only check |
| Worker runtime test (real workerd via `wrangler`'s `unstable_dev`) | See below |

The decisive test ran three variants of the same call inside the real Workers runtime:

| Variant | Result in workerd |
|---|---|
| `fetch` stored on an object and called as `holder.fetchImpl(url, init)` (what `ResendProvider` did) | **`TypeError: Illegal invocation: function called with incorrect 'this' reference`** |
| Plain `fetch(url, init)` | HTTP 401 (normal) |
| Plain `fetch` without the timeout signal | HTTP 401 (normal) |

So every send threw before any request left the Worker. My `catch` block then turned any exception into the message `Resend request failed or timed out`, which hid the real error and pointed away from the cause. My unit tests missed it because they injected a mock `fetch`, which has no `this` restriction.

Limits of this conclusion: I reproduced the exception in the Workers runtime and it explains the exact log text. I did not capture the owner's own stack trace, because the old code discarded it.

## 2. Affected code

| File | Problem | Fix |
|---|---|---|
| `workers/commerce-api/src/email.ts` (`ResendProvider.sendOtp`) | Called `this.fetchImpl(...)`, a method-style call on the global `fetch`. Caught every exception and labelled it "failed or timed out" | The provider now passes a free-function wrapper to the new client, which calls `fetchFn(...)` directly |
| `workers/commerce-api/src/resendClient.ts` (new) | n/a | HTTP call plus classification and redaction, with no imports so the diagnostic script can reuse it |
| `workers/commerce-api/src/otp.ts` | Logged only a generic error | Logs and stores a safe one-line summary (see section 4) |

Not changed: OTP generation, HMAC storage, expiry, verification limits, email/product binding, the one-time verification token, rate limits, schemas, and all existing D1 records. Nothing in production configuration was touched. Nothing was deployed.

## 3. Error classification

`resendClient.ts` now distinguishes these failures instead of calling everything a timeout:

| Kind | Triggered by |
|---|---|
| `missing_api_key` | No key configured (no network call is made) |
| `invalid_api_key` | HTTP 401, or Resend names `invalid_api_key` or `restricted_api_key` |
| `unverified_domain` | Resend's "domain is not verified" or "only send testing emails" validation errors |
| `invalid_sender` | `invalid_from_address`, or a malformed `from` message |
| `invalid_payload` | HTTP 400 or 422 validation errors (recipient, fields) |
| `provider_rate_limited` | HTTP 429, `rate_limit_exceeded`, `daily_quota_exceeded` |
| `provider_server_error` | HTTP 5xx |
| `provider_rejected` | Any other non-2xx |
| `timeout` | Only an actual `TimeoutError` or `AbortError` |
| `network` | Connection, DNS, TLS or socket failures, with the cause code (for example `ENOTFOUND`) |
| `unexpected` | Anything else, such as a bug like the one above. Not reported as a timeout |

Each failure captures: the actual HTTP status, Resend's error name and message (redacted), whether it was a timeout or a network error, and a request correlation id (`x-request-id`, or `cf-ray`) when the response carries one. Provider documentation was used for the error names; I could not trigger most of them against the live service, so the 401, 403, 422, 429 and 5xx classes are covered by tests with mocked responses, not by real Resend replies.

## 4. What is and is not logged

Logged and stored in `email_delivery_logs.last_error` (about 200 characters) and `provider_response` (structured, redacted): `kind`, `http`, `name`, `error`, `cause`, `request_id`, and the redacted provider `message`. Example log line:

```
[otp] email_delivery_failed kind=unverified_domain http=403 name=validation_error request_id=req_xyz message="The mail.phixl.online domain is not verified. [email]"
```

Never logged or stored: API keys, `Authorization` headers, OTP values, full message bodies, or recipient addresses in log lines. Redaction removes email addresses, `re_...` key-shaped strings, `Bearer ...` tokens and six-digit runs from provider messages. The recipient address still sits in `email_delivery_logs.to_email`, which existed before this change, and the OTP hash table keeps the normalised email it needs for verification.

**Customer-facing response is unchanged and generic:** HTTP 502, `{"error":{"code":"email_delivery_failed","message":"We could not send the verification email. Please try again."}}`. A test asserts it contains none of the provider name, domain wording, status, request id or key. A failed send still stores no OTP, releases the resend cooldown, and leaves any earlier valid OTP intact.

## 5. Safe diagnostic command

`scripts/diagnose-resend.mjs` is a local command. It is not an API route and does not touch the Worker, the OTP logic, rate limits or the database.

```powershell
# Checks only, sends nothing
node --experimental-strip-types scripts/diagnose-resend.mjs

# Checks plus exactly one test email, to an address you supply explicitly (your own inbox)
node --experimental-strip-types scripts/diagnose-resend.mjs --to you@example.com
```

It reports: key and secret present (never the value), reachability and key validity, whether the sender domain `mail.phixl.online` is added and verified (needs a full-access key), and, with `--to`, one test send with its classified result. The test message has no code. It sends only to the single address you pass.

I ran the checks-only mode: key present, Resend reachable, the key is send-only so domains could not be listed. No test email was sent because no owner address was supplied.

## 6. Test results (actual)

| Command | Result |
|---|---|
| `npm run lint` | exit 0 |
| `npm run build` | `Compiled successfully`, `Generating static pages (11/11)`, exit 0 |
| `npx tsc --noEmit -p workers/commerce-api` | exit 0 |
| `npm run test:worker` | 2 files, **56 tests passed** (was 43; 13 new) |
| `wrangler d1 migrations list phixl-commerce --local` | `No migrations to apply!` |
| `node scripts/check-product-api.mjs` | all PASS, including 7 OTP checks (this ran against the owner's Worker, which now has `.dev.vars` loaded). The real-delivery step is SKIP |
| Secrets scan of tracked-candidate files | clean |
| Local D1 | unchanged (1 product, 2 assets, 9900 paise). Not reset |

New tests cover: the global `fetch` is called as a free function (and the test fails if the old method-style call is put back; I checked by reintroducing it), a bug in our code is reported as `unexpected` not `timeout`, a real timeout versus a network failure, nine Resend error classes, a missing key with no network call, redaction of email, key and code, and the generic customer response plus safe logs for a 403 unverified-domain reply.

## 7. Required owner action

1. Make sure the Worker has the fix. `wrangler dev` reloads on file changes. If unsure, stop it with Ctrl+C and start it again.
2. Run the diagnostic with your own address (sends one test email):
   `node --experimental-strip-types scripts/diagnose-resend.mjs --to <your email>`
3. Read the result line:
   - `PASS Resend accepted the test email`: Resend queued it. Then check your inbox and spam folder. Only an email you actually receive proves delivery.
   - `kind=unverified_domain`: in the Resend dashboard, open **Domains**, add `mail.phixl.online`, add the SPF and DKIM DNS records Resend shows, wait for status **verified**.
   - `kind=invalid_api_key`: create a new key in Resend (at least "Sending access") and put it in `workers/commerce-api/.dev.vars`. Edit that file yourself. Do not paste the key into chat, source files or commits.
   - `kind=invalid_sender`: the from address must be on the verified domain (`orders@mail.phixl.online`).
   - `kind=provider_rate_limited`: wait, or check the Resend plan quota.
4. If the project's Resend account has no verified domain yet and you only want to test now, Resend's test sender can send only to the account owner's own address. Tell me before I change the sender.

## 8. Next test command

After the diagnostic shows `PASS` and you see the email in your inbox, run the full OTP delivery path:

```powershell
node scripts/check-product-api.mjs --deliver you@example.com
```

This sends one real OTP email through the Worker. The code is never printed. Enter it on the checkout page to finish the verification test.

## 9. Not claimed

- Email delivery has **not** succeeded. No message has been received by the owner.
- The sender domain verification and the key's permissions are unknown. The send-only key cannot list domains.
- I did not test from a deployed Cloudflare Worker. Only local workerd, unit tests and direct HTTPS checks were run.
- The Git repository still does not exist in this directory. Nothing was staged or committed.
