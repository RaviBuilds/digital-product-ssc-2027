import Link from "next/link";
import { Shell } from "@/components/Shell";
import { PRODUCT } from "@/lib/config";
import { buildPolicyMetadata } from "@/lib/seo/metadata";

export const metadata = buildPolicyMetadata("/privacy/");

export default function Page() {
  const support = PRODUCT.email.supportEmail;
  return (
    <Shell>
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-10 leading-relaxed">
        <h1 className="text-2xl font-bold">Privacy policy</h1>
        <p className="text-sm text-slate-600">Last updated: 5 December 2026</p>

        <p>
          This page explains what information PHIXL collects when you buy a digital product here, why, and who else handles it. We keep it to what we need to sell
          you the product and look after your order.
        </p>

        <h2 className="pt-2 text-lg font-semibold">1. What we collect</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <strong>Your email address</strong>, which you type at checkout and confirm with a six-digit code. We use it to send that code, your files and any
            reply to your support request.
          </li>
          <li>
            <strong>Order details</strong>: the product, the price, the time of purchase, your order reference, the Razorpay order and payment identifiers, the
            status of your payment, and a record that you accepted the Terms and the Refund policy (with the version you accepted).
          </li>
          <li>
            <strong>Download activity</strong>: how many times each of your files was downloaded through your links.
          </li>
          <li>
            <strong>Technical data to protect the service</strong>: to limit abuse we count requests per network address. We store your IP address only as a keyed
            one-way hash, not in readable form.
          </li>
        </ul>
        <p>We do not create user accounts or passwords. We do not collect your card, UPI or bank details.</p>

        <h2 className="pt-2 text-lg font-semibold">2. Payment details</h2>
        <p>
          You pay inside Razorpay&apos;s secure window. Razorpay collects and processes your card, UPI or bank details under its own privacy policy. We receive
          only the result of the payment (for example, the payment identifier, amount and whether it succeeded or was refunded).
        </p>

        <h2 className="pt-2 text-lg font-semibold">3. Who else handles your information</h2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <strong>Razorpay</strong> processes payments and refunds.
          </li>
          <li>
            <strong>Resend</strong> delivers our emails (the verification code and your order email with your files).
          </li>
          <li>
            <strong>Cloudflare</strong> hosts our website, our server code, our database and the private storage that holds the product files.
          </li>
          <li>
            <strong>Meta (Facebook)</strong>: our pages use the Meta Pixel to measure our Facebook and Instagram ads. It records page visits, the start
            of a checkout and completed purchases (product, amount and order reference), and sets a Meta cookie in your browser. We do not send Meta your
            email address. Meta handles this data under its own privacy policy. You can limit it in your Facebook ad settings or by blocking third-party
            cookies and trackers in your browser.
          </li>
          <li>
            <strong>Google (Google Tag Manager and Google Analytics)</strong>: our pages load a Google tag to measure how people use the site. It records
            which pages are viewed, clicks on our buttons (for example the buttons on our free guides), the device and browser type and an approximate
            location, and it sets Google cookies in your browser. We do not send Google your email address or payment details. Google handles this data
            under its own privacy policy. You can limit it with Google&apos;s ad settings, the Google Analytics opt-out browser add-on, or by blocking
            third-party cookies and trackers in your browser.
          </li>
        </ul>
        <p>These providers act for us and may process data outside India. We do not sell your information. Apart from the ad measurement by Meta and the usage measurement by Google described above, we do not use it for advertising.</p>

        <h2 className="pt-2 text-lg font-semibold">4. How long we keep it</h2>
        <p>
          We keep order and payment records for as long as we need them to support you, handle refunds and meet accounting and legal duties. Verification codes
          expire after 10 minutes and are stored only as a keyed hash.
        </p>

        <h2 className="pt-2 text-lg font-semibold">5. Your choices</h2>
        <p>
          You can ask us what we hold about you, ask us to correct it, or ask us to delete what we are not required to keep. Write to{" "}
          <a className="underline" href={`mailto:${support}`}>
            {support}
          </a>{" "}
          from the email address you used and include your order reference. We aim to reply within 2 working days.
        </p>

        <h2 className="pt-2 text-lg font-semibold">6. Changes</h2>
        <p>
          If we change this policy, we will update the date above. For how we sell and refund, see the <Link className="underline" href="/terms/">Terms</Link> and the{" "}
          <Link className="underline" href="/refund-policy/">Refund and cancellation policy</Link>.
        </p>
      </div>
    </Shell>
  );
}
