import Link from "next/link";
import { Shell } from "@/components/Shell";
import { PRODUCT } from "@/lib/config";
import { buildPolicyMetadata } from "@/lib/seo/metadata";

export const metadata = buildPolicyMetadata("/terms/");

export default function Page() {
  const support = PRODUCT.email.supportEmail;
  return (
    <Shell>
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-10 leading-relaxed">
        <h1 className="text-2xl font-bold">Terms of use and sale</h1>
        <p className="text-sm text-slate-600">Last updated: 1 December 2026</p>

        <p>
          These terms apply when you buy a digital product from PHIXL (&quot;we&quot;, &quot;us&quot;) on this website. By ticking the box at checkout and paying,
          you agree to them and to our <Link className="underline" href="/refund-policy/">Refund and cancellation policy</Link>, which is part of these terms.
        </p>

        <h2 className="pt-2 text-lg font-semibold">1. What you are buying</h2>
        <p>
          You are buying digital files (for example a PDF planner and a searchable HTML companion), as listed on the product and checkout pages. No
          physical item is sent. The product is a study aid. We do not promise any exam result or marks.
        </p>

        <h2 className="pt-2 text-lg font-semibold">2. Price and payment</h2>
        <p>
          Prices are in Indian rupees (INR) and are the price shown at checkout. Payment is taken by Razorpay. You enter your card, UPI or bank details only in
          Razorpay&apos;s secure window. We never see or store them. An order is confirmed only when Razorpay tells our server that your payment was captured. Reaching
          a web page is not proof of payment.
        </p>

        <h2 className="pt-2 text-lg font-semibold">3. Email verification and delivery</h2>
        <p>
          Before you pay we send a six-digit code to your email address to confirm that it is yours. Please type your address carefully, because your files are
          sent to it.
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>After payment is confirmed, the files appear on the confirmation page and are emailed to the address you verified, usually within a few minutes.</li>
          <li>Your download links are personal to your order and stay active for 72 hours from payment confirmation.</li>
          <li>Each file can be downloaded up to 10 times through its link. Using up the limit on one file does not affect the others.</li>
          <li>Keep your own copy of the files. If a link has expired or a limit is reached, write to us and we will help.</li>
        </ul>

        <h2 className="pt-2 text-lg font-semibold">4. Your licence</h2>
        <p>
          You get a personal, non-exclusive, non-transferable licence to use the files for your own study, and to print them for your own use. You may not
          sell, share, upload, publish or distribute the files or your download links, and you may not remove our name or notices. All rights in the content
          stay with us.
        </p>

        <h2 className="pt-2 text-lg font-semibold">5. Versions and updates</h2>
        <p>
          You receive the version of the product that was current when you paid. If we publish a newer version later, you keep access to the version you bought,
          even if we stop selling it. We may offer newer versions separately.
        </p>

        <h2 className="pt-2 text-lg font-semibold">6. Refunds</h2>
        <p>
          Refunds are explained in the <Link className="underline" href="/refund-policy/">Refund and cancellation policy</Link>. In short: because the files are
          delivered immediately and cannot be taken back, we do not refund a change of mind after delivery, but we do refund when you are charged and do not
          receive working files. A full refund ends your download access.
        </p>

        <h2 className="pt-2 text-lg font-semibold">7. Fair use</h2>
        <p>
          Do not try to bypass the email check, the payment check or the download limits, and do not use automated tools against this website. We may refuse or
          cancel an order that shows abuse and refund the amount paid.
        </p>

        <h2 className="pt-2 text-lg font-semibold">8. Our responsibility</h2>
        <p>
          We take care to supply files that open and work as described. To the extent the law allows, our total responsibility for any claim about a purchase is
          limited to the amount you paid for that purchase. Nothing here limits any right you have under Indian consumer law that cannot be limited.
        </p>

        <h2 className="pt-2 text-lg font-semibold">9. Your data</h2>
        <p>
          How we handle your email address and order details is described in the <Link className="underline" href="/privacy/">Privacy policy</Link>.
        </p>

        <h2 className="pt-2 text-lg font-semibold">10. Changes to these terms</h2>
        <p>
          We may update these terms. The version you accepted at checkout, recorded with your order, applies to that purchase. Changes apply to later purchases.
        </p>

        <h2 className="pt-2 text-lg font-semibold">11. Governing law and contact</h2>
        <p>
          These terms are governed by the laws of India. Courts in Maharashtra, India have jurisdiction, without taking away any right you have to approach a
          consumer forum where you live. For questions or complaints, write to{" "}
          <a className="underline" href={`mailto:${support}`}>
            {support}
          </a>{" "}
          with your order reference. We aim to reply within 2 working days.
        </p>
      </div>
    </Shell>
  );
}
