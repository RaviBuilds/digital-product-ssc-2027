import Link from "next/link";
import { Shell } from "@/components/Shell";
import { PRODUCT } from "@/lib/config";
import { buildPolicyMetadata } from "@/lib/seo/metadata";

export const metadata = buildPolicyMetadata("/refund-policy/");

export default function Page() {
  const support = PRODUCT.email.supportEmail;
  return (
    <Shell>
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-10 leading-relaxed">
        <h1 className="text-2xl font-bold">Refund and cancellation policy</h1>
        <p className="text-sm text-slate-600">Last updated: 1 December 2026</p>

        <div className="rounded border border-slate-300 bg-slate-50 p-4">
          <p className="font-semibold">In short</p>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            <li>You get a refund if you are charged and do not receive working files, or if you are charged twice for the same order.</li>
            <li>We do not refund a change of mind after the files have been delivered, because delivered files cannot be taken back.</li>
            <li>A full refund ends your download access. A partial refund does not.</li>
            <li>Files already downloaded, and files attached to your email, cannot be recalled.</li>
          </ul>
        </div>

        <h2 className="pt-2 text-lg font-semibold">1. When we refund</h2>
        <p>We refund the amount you paid in these cases:</p>
        <ul className="list-disc space-y-1 pl-6">
          <li>Your payment was confirmed, but you did not receive your files within 24 hours and we cannot fix it.</li>
          <li>A file is damaged or will not open, and we cannot send you a working replacement.</li>
          <li>You were charged more than once for the same order. We refund the extra payment.</li>
          <li>We cancel your order for a reason on our side.</li>
        </ul>

        <h2 className="pt-2 text-lg font-semibold">2. When we do not refund</h2>
        <p>
          The files are digital and are delivered to you immediately, so we do not refund a change of mind, a wrong purchase or a missed exam date after the
          files have been delivered. Please read the product page before you pay.
        </p>

        <h2 className="pt-2 text-lg font-semibold">3. How to ask for a refund</h2>
        <p>
          Write to{" "}
          <a className="underline" href={`mailto:${support}`}>
            {support}
          </a>{" "}
          within 7 days of your purchase. Include your order reference (it starts with PHX-) and the email address you used. Tell us what went wrong. We aim to
          reply within 2 working days.
        </p>

        <h2 className="pt-2 text-lg font-semibold">4. How refunds are paid</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>Refunds go back to the original payment method through Razorpay.</li>
          <li>After we approve a refund, banks usually take 5 to 7 working days to show it. We cannot speed up your bank.</li>
          <li>
            A <strong>full refund</strong> ends your access. Your download links stop working. This can take a few minutes after the refund is processed, and
            occasionally longer if the payment provider is slow to notify us. Any email we have not yet sent is cancelled.
          </li>
          <li>
            A <strong>partial refund</strong> does not end your access. Your links keep working until they expire.
          </li>
        </ul>

        <h2 className="pt-2 text-lg font-semibold">5. Files that have already been delivered</h2>
        <p>
          Once files have been downloaded to your device, or delivered as attachments to your email, they cannot be recalled or deleted by us. A refund ends your
          future access only. After a full refund you agree to stop using the files and to delete your copies.
        </p>

        <h2 className="pt-2 text-lg font-semibold">6. Cancelling an order</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>If you close the payment window before paying, no order is completed and you are not charged. You can start again from checkout.</li>
          <li>After payment is confirmed, the order cannot be cancelled, because the files are delivered straight away. See section 1 for refunds.</li>
        </ul>

        <h2 className="pt-2 text-lg font-semibold">7. Money taken but order not confirmed</h2>
        <p>
          If your bank shows a debit but the confirmation page says your payment failed, please do not pay again. Wait a few minutes, then check your email. If
          nothing arrives, write to us with the debit details. Unconfirmed debits are normally returned by your bank within 5 to 7 working days.
        </p>

        <p className="pt-2 text-sm text-slate-600">
          See also our <Link className="underline" href="/terms/">Terms of use and sale</Link>.
        </p>
      </div>
    </Shell>
  );
}
