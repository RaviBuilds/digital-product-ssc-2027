"use client";

import { useT } from "@/components/landing/i18n";
import { PRODUCT } from "@/lib/config";

/**
 * Footer help link for a buyer who paid but cannot find the files. It opens an email to the product's existing support address
 * (the same one the rest of the site uses), asking for the registered mobile number or the Razorpay Payment ID.
 */
export function RecoveryHelpLink() {
  const t = useT();
  const subject = t("Bought the planner but cannot find my files", "प्लॅनर खरेदी केला पण फाइल्स सापडत नाहीत");
  const body = t(
    "Hello,\nI paid for the SSC 2027 planner but cannot find my files.\nMy registered mobile number: \nRazorpay Payment ID (if I have it): \n",
    "नमस्कार,\nमी SSC 2027 प्लॅनरचे पेमेंट केले आहे पण माझ्या फाइल्स सापडत नाहीत.\nमाझा नोंदणीकृत मोबाईल नंबर: \nRazorpay Payment ID (असल्यास): \n",
  );
  const href = `mailto:${PRODUCT.email.supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return (
    <p className="text-xs">
      <a className="underline underline-offset-2 hover:text-navy" href={href}>
        {t("Bought but can't find your files?", "खरेदी केली पण फाइल्स सापडत नाहीत?")}
      </a>
      <span className="text-muted">
        {t(
          " Write to us with your registered mobile number or Razorpay Payment ID.",
          " तुमचा नोंदणीकृत मोबाईल नंबर किंवा Razorpay Payment ID सोबत आम्हाला लिहा.",
        )}
      </span>
    </p>
  );
}
