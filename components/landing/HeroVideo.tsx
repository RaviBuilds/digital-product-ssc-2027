"use client";

import { useEffect, useRef, useState } from "react";
import { BuyButton } from "./BuyButton";
import { useT } from "./i18n";
import { useLivePrice } from "./ProductContext";
import { AiLabel } from "./ui";

/** One ad file with sound. Nothing is fetched until the visitor taps play (preload="none" everywhere). */
const VIDEO_SRC = "/media/ssc-ad-drama.mp4";
export const VIDEO_POSTER = "/media/ssc-planner-mother-booklet.webp";

function PlayIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={className} fill="currentColor">
      <path d="M6.3 3.8a1 1 0 0 1 1.5-.86l8.4 5.2a1 1 0 0 1 0 1.72l-8.4 5.2a1 1 0 0 1-1.5-.86V3.8Z" />
    </svg>
  );
}

/** Full ad with sound in a modal. Opened by a tap, so browsers allow sound. Esc, backdrop or Close dismisses it. */
function VideoDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const price = useLivePrice();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={t("How the planner works, 44-second video", "प्लॅनर कसा वापरायचा, 44 सेकंदांचा व्हिडिओ")}
      onClose={onClose}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("[data-video-panel]")) ref.current?.close();
      }}
      className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-ink-900/90"
    >
      <div className="flex h-full items-center justify-center p-3 sm:p-6">
        <div data-video-panel className="flex w-full max-w-[min(25rem,calc((100dvh-9.5rem)*0.5625))] flex-col gap-3">
          <video
            src={VIDEO_SRC}
            poster={VIDEO_POSTER}
            controls
            autoPlay
            playsInline
            preload="none"
            className="aspect-[9/16] w-full rounded-2xl bg-black object-cover shadow-2xl"
          />
          <div className="flex items-center gap-2">
            <BuyButton size="md" arrow className="flex-1">
              {price ? t(`Get it for ${price}`, `${price} मध्ये घ्या`) : t("Get the planner", "प्लॅनर घ्या")}
            </BuyButton>
            <button
              type="button"
              autoFocus
              onClick={() => ref.current?.close()}
              className="min-h-12 rounded-[14px] border border-cream/30 px-4 font-bold text-cream transition hover:bg-cream/10"
            >
              {t("Close", "बंद करा")}
            </button>
          </div>
          <AiLabel className="text-center text-cream/60" />
        </div>
      </div>
    </dialog>
  );
}

/**
 * Ad preview. Shows the poster only and fetches no video bytes (the file is large) until the visitor taps,
 * which opens the film with sound in a modal.
 */
export function HeroVideo({ className = "" }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <figure className={className}>
      <div className="relative mx-auto aspect-[9/16] max-w-[340px] overflow-hidden rounded-[1.1rem] bg-ink-900 shadow-photo ring-1 ring-ink-900/10 sm:rounded-[1.4rem]">
        <video
          src={VIDEO_SRC}
          poster={VIDEO_POSTER}
          muted
          playsInline
          preload="none"
          aria-hidden
          tabIndex={-1}
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("Play the 44-second video with sound", "44 सेकंदांचा व्हिडिओ आवाजासह पाहा")}
          className="group absolute inset-0 flex items-end justify-center bg-linear-to-t from-ink-900/55 via-transparent to-transparent p-2.5 sm:p-4"
        >
          <span className="inline-flex items-center gap-2 rounded-full bg-cream py-1.5 pl-1.5 pr-3.5 text-[0.8125rem] font-bold leading-none text-ink-900 shadow-lg transition group-hover:scale-[1.03] sm:text-[0.9375rem]">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rani text-white sm:h-8 sm:w-8">
              <PlayIcon className="ml-0.5 h-3.5 w-3.5" />
            </span>
            <span className="whitespace-nowrap pt-0.5">
              <span className="sm:hidden">{t("Watch", "पाहा")}</span>
              <span className="hidden sm:inline">{t("Watch with sound", "आवाजासह पाहा")}</span>
            </span>
            <span className="pt-0.5 font-medium text-ink-900/55">0:44</span>
          </span>
        </button>
      </div>
      <figcaption>
        <AiLabel className="mt-2 block text-ink/55" />
      </figcaption>
      {open && <VideoDialog onClose={() => setOpen(false)} />}
    </figure>
  );
}
