"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "./i18n";
import { InlineCta } from "./InlineCta";
import { Section } from "./ui";

/** True while a page is rendered inside the zoom lightbox, where type is enlarged. */
const ZoomCtx = createContext(false);

const SAFFRON = "#D97706";
const NAVY = "#102A4C";

function Box({ checked = false }: { checked?: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border border-[#102A4C]/70 bg-white align-middle"
    >
      {checked && (
        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke={NAVY} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m2.5 6.5 2.3 2.3 4.7-5" />
        </svg>
      )}
    </span>
  );
}

/** A4-proportioned sheet with running header and footer, and the planner's छापा (print) corner badge. */
function Paper({ page, pageRange, print = true, children }: { page: string; pageRange: string; print?: boolean; children: ReactNode }) {
  const z = useContext(ZoomCtx);
  return (
    <div
      lang="mr"
      className={`relative mx-auto flex w-full max-w-[34rem] flex-col rounded-[3px] border border-[#d9d3c5] bg-white p-4 shadow-[0_2px_0_#e4dece,0_18px_36px_-18px_rgba(16,42,76,0.45)] sm:p-6 md:min-h-[36rem] ${
        z ? "max-w-none" : ""
      }`}
    >
      {print && (
        <span
          className="absolute right-0 top-0 rounded-bl-lg border-b border-l px-2.5 py-1 text-[11px] font-bold leading-none"
          style={{ borderColor: SAFFRON, background: "#FEF3C7", color: "#92400E" }}
        >
          छापा
        </span>
      )}
      <div
        className={`mb-4 flex items-center justify-between gap-3 border-b-2 pb-2 pr-12 font-semibold ${
          z ? "text-sm" : "text-[11px] sm:text-xs"
        }`}
        style={{ borderColor: NAVY, color: NAVY }}
      >
        <span>दहावी 2027 अभ्यास प्लॅनर • आवृत्ती 1.1</span>
        <span className="shrink-0 text-muted">{pageRange}</span>
      </div>
      <div className="flex-1">{children}</div>
      <div
        className={`mt-5 flex items-center justify-between gap-3 border-t border-[#102A4C]/25 pt-2 text-muted ${
          z ? "text-xs" : "text-[10px] sm:text-[11px]"
        }`}
      >
        <span>दहावी 2027 अभ्यास प्लॅनर • आवृत्ती 1.1</span>
        <span className="font-semibold text-navy">{page}</span>
      </div>
    </div>
  );
}

/** Shared text sizes: small on the page, larger in the lightbox. */
function useSizes() {
  const z = useContext(ZoomCtx);
  const small = z ? "text-sm" : "text-[11px] sm:text-xs";
  return {
    small,
    h4: z ? "text-xl" : "text-base",
    th: `border border-navy/30 bg-[#102A4C] px-2 py-1.5 text-left font-semibold text-white ${small}`,
    td: `border border-[#d9d3c5] px-2 py-2 text-ink ${small}`,
  };
}

const blank = <span className="inline-block h-3 w-8 border-b border-dashed border-muted/70 align-middle" />;

export function WeeklyCard() {
  const s = useSizes();
  const subjects = ["गणित", "विज्ञान", "सामाजिक शास्त्रे", "मराठी", "दुसरी भाषा", "इंग्रजी"];
  return (
    <Paper page="पान 18" pageRange="पाने 18–28">
      <h4 className={`${s.h4} font-bold text-navy`}>आठवड्याचे कार्ड</h4>
      <p className={`mb-3 text-muted ${s.small}`}>1 सत्र = 45 मिनिटे अभ्यास + 10 मिनिटे विश्रांती</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={s.th}>विषय</th>
            <th className={s.th}>कमी वेळ</th>
            <th className={s.th}>मध्यम वेळ</th>
            <th className={s.th}>जास्त वेळ</th>
          </tr>
        </thead>
        <tbody>
          {subjects.map((sub) => (
            <tr key={sub}>
              <td className={`${s.td} font-medium`}>{sub}</td>
              <td className={s.td}>{blank}</td>
              <td className={s.td}>{blank}</td>
              <td className={s.td}>{blank}</td>
            </tr>
          ))}
          <tr className="bg-saffron-soft">
            <td className={`${s.td} font-bold text-saffron-ink`}>आठवड्याची एकूण सत्रे</td>
            <td className={`${s.td} font-bold text-saffron-ink`}>12</td>
            <td className={`${s.td} font-bold text-saffron-ink`}>18</td>
            <td className={`${s.td} font-bold text-saffron-ink`}>25</td>
          </tr>
        </tbody>
      </table>
      <div className={`mt-4 border-l-4 bg-saffron-soft px-3 py-2 text-saffron-ink ${s.small}`} style={{ borderColor: SAFFRON }}>
        <p>
          <b>रविवारचा नियम:</b> रविवारी पुढच्या आठवड्यासाठी धडे निवडा. चुकांच्या नोंदीतील वारंवार चुकलेले धडे आधी घ्या.
        </p>
        <ul className="mt-2 space-y-1.5 text-ink">
          <li className="flex items-center gap-2">
            <Box /> पुढच्या आठवड्याचे धडे निवडले
          </li>
          <li className="flex items-center gap-2">
            <Box /> चुकांच्या नोंदीतील धडे आधी घेतले
          </li>
        </ul>
      </div>
    </Paper>
  );
}

export function ExamGap() {
  const s = useSizes();
  const row = `grid grid-cols-[5.25rem_1fr] gap-3 border-b border-[#d9d3c5] py-2 ${s.small}`;
  return (
    <Paper page="पान 36" pageRange="पाने 36–40">
      <h4 className={`${s.h4} font-bold text-navy`}>परीक्षेच्या काळाचा क्रम</h4>
      <p className={`mb-3 text-muted ${s.small}`}>उदाहरण: मार्ग A (तारखा 2027 च्या वेळापत्रकानुसार)</p>
      <div className="border-t-2 border-navy">
        <div className={row}>
          <b className="text-navy">15 फेब्रु</b>
          <span className="font-semibold text-ink">मराठी पेपर</span>
        </div>
        <div className={`${row} bg-paper`}>
          <b className="text-saffron-ink">16–21 फेब्रु</b>
          <span>मधले (गॅप) दिवस: रोजचा क्रम खाली</span>
        </div>
        <div className={row}>
          <b className="text-navy">22 फेब्रु</b>
          <span className="font-semibold text-ink">इंग्रजी पेपर</span>
        </div>
        <div className={row}>
          <b className="text-navy">2 मार्च</b>
          <span className="font-semibold text-ink">बीजगणित</span>
        </div>
        <div className={row}>
          <b className="text-navy">4 मार्च</b>
          <span className="font-semibold text-ink">भूमिती</span>
        </div>
      </div>
      <h5 className={`mt-4 font-bold text-navy ${s.small}`}>गॅप दिवसाचा क्रम</h5>
      <ol className={`mt-2 space-y-1.5 ${s.small}`}>
        {[
          ["1–2", "उजळणी"],
          ["3", "सराव"],
          ["4", "चुका"],
          ["", "आराम + उद्याची तयारी"],
        ].map(([n, label]) => (
          <li key={label} className="flex items-center gap-2 rounded-md border border-[#d9d3c5] px-2.5 py-1.5">
            <Box />
            <span className="min-w-9 rounded bg-[#102A4C] px-1.5 py-0.5 text-center font-bold text-white">{n || "✓"}</span>
            <span className="font-medium text-ink">{label}</span>
          </li>
        ))}
      </ol>
    </Paper>
  );
}

export function MistakeLog() {
  const s = useSizes();
  const z = useContext(ZoomCtx);
  const tags = ["समजले नव्हते", "घाईत चूक", "वेळ कमी पडला", "अजून शिकायचे आहे"];
  const heads = ["विषय", "धडा", "काय चुकले?", "प्रकार", "बरोबर उपाय", "पुन्हा सोडवले"];
  return (
    <Paper page="पान 33" pageRange="पान 33">
      <h4 className={`${s.h4} font-bold text-navy`}>चुकांची नोंद</h4>
      <p className={`mb-3 text-muted ${s.small}`}>चूक का झाली ते लिहा. वारंवार चुकलेले धडे रविवारच्या नियोजनात येतात.</p>
      <div className="overflow-x-auto">
        <table className={`w-full border-collapse ${z ? "min-w-[34rem]" : "min-w-[26rem]"}`}>
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h} className={s.th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[0, 1, 2, 3, 4].map((r) => (
              <tr key={r}>
                {heads.map((h, c) => (
                  <td key={h} className={`${s.td} h-8 ${c === 5 ? "text-center" : ""}`}>
                    {c === 5 && <Box />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`mb-2 mt-4 font-bold text-navy ${s.small}`}>चुकीचा प्रकार (4 कारणे)</p>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag, i) => (
          <span
            key={tag}
            className={`inline-flex items-center gap-1.5 rounded-full border border-saffron/50 bg-saffron-soft px-2.5 py-1 font-semibold text-saffron-ink ${s.small}`}
          >
            <Box /> {i + 1}. {tag}
          </span>
        ))}
      </div>
    </Paper>
  );
}

function ParentGuide() {
  const s = useSizes();
  return (
    <Paper page="पाने 44–45" pageRange="पाने 43–46" print={false}>
      <h4 className={`${s.h4} font-bold text-navy`}>पालकांसाठी विभाग</h4>
      <div className={`mt-3 rounded-md border border-[#d9d3c5] bg-paper p-3 ${s.small}`}>
        <p className="font-bold text-navy">परीक्षेच्या महत्त्वाच्या तारखा (एका पानावर)</p>
        <p className="mt-1 text-ink">परीक्षा 15 फेब्रुवारी ते 15 मार्च 2027. अंतिम तारखा शाळेचे वेळापत्रक व हॉल तिकिटाशी जुळवून घ्या.</p>
      </div>
      <div className={`mt-3 border-l-4 bg-saffron-soft p-3 text-saffron-ink ${s.small}`} style={{ borderColor: SAFFRON }}>
        <p className="font-bold">शांत संवाद</p>
        <p className="mt-1">
          <span className="line-through opacity-70">“किती तास?”</span> ऐवजी विचारा: <b>“या आठवड्याचे कार्ड काय सांगते?”</b>
        </p>
      </div>
      <div className={`mt-3 rounded-md border border-[#d9d3c5] p-3 ${s.small}`}>
        <p className="font-bold text-navy">घरचे नियम</p>
        <p className="mt-1 flex items-start gap-2 text-ink">
          <span className="mt-0.5">
            <Box />
          </span>
          फोन आणि झोपेचे नियम दोघे मिळून ठरवा आणि सही करा.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-6 text-muted">
          <div className="border-t border-muted/60 pt-1">विद्यार्थी</div>
          <div className="border-t border-muted/60 pt-1">पालक</div>
        </div>
      </div>
      <p className={`mt-3 text-muted ${s.small}`}>Tele-MANAS मोफत हेल्पलाइनची माहिती या विभागात आहे.</p>
    </Paper>
  );
}

const TABS = [
  { id: "weekly", label: "आठवड्याचे कार्ड", en: "Pages 18–28", mr: "पाने 18–28" },
  { id: "gap", label: "परीक्षेच्या काळाचा क्रम", en: "Pages 36–40", mr: "पाने 36–40" },
  { id: "log", label: "चुकांची नोंद", en: "Page 33", mr: "पान 33" },
  { id: "parent", label: "पालकांसाठी विभाग", en: "Pages 43–46", mr: "पाने 43–46" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function PageView({ id }: { id: TabId }) {
  if (id === "weekly") return <WeeklyCard />;
  if (id === "gap") return <ExamGap />;
  if (id === "log") return <MistakeLog />;
  return <ParentGuide />;
}

/** Accessible lightbox built on <dialog>: Esc and backdrop click close it, focus returns to the Zoom button. */
function ZoomModal({ id, title, onClose }: { id: TabId; title: string; onClose: () => void }) {
  const t = useT();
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
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("[data-zoom-panel]")) ref.current?.close();
      }}
      className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0"
    >
      <div className="flex h-full items-center justify-center p-2 sm:p-6">
        <div
          data-zoom-panel
          className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-[#F3EFE6] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#d9d3c5] px-4 py-2.5">
            <p lang="mr" className="text-sm font-bold text-navy">
              {title}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => ref.current?.close()}
              className="min-h-9 rounded-lg bg-navy px-3 text-sm font-semibold text-white hover:bg-navy-soft"
            >
              {t("Close (Esc)", "बंद करा (Esc)")}
            </button>
          </div>
          <div className="overflow-auto p-3 sm:p-6">
            <p className="mb-3 text-xs text-muted sm:hidden">{t("Swipe sideways to see every column.", "सर्व स्तंभ पाहण्यासाठी बाजूला सरकवा.")}</p>
            <div className="mx-auto min-w-[40rem] max-w-3xl">
              <ZoomCtx.Provider value>
                <PageView id={id} />
              </ZoomCtx.Provider>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function Previews() {
  const t = useT();
  const [active, setActive] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const tab = TABS[active];

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") setActive((active + 1) % TABS.length);
    else if (e.key === "ArrowLeft") setActive((active + TABS.length - 1) % TABS.length);
    else return;
    e.preventDefault();
  };

  return (
    <Section
      id="previews"
      index={3}
      kicker={t("Page previews", "पानांची झलक")}
      title={t("Look inside before you buy.", "खरेदीपूर्वी आत डोकावून पाहा.")}
      intro={t(
        "Four of the pages your child will use most, in the same structure as the printed planner.",
        "मूल सर्वात जास्त वापरणार असलेली चार पाने, छापील प्लॅनरच्या मांडणीप्रमाणेच.",
      )}
    >
      <div
        role="tablist"
        aria-label={t("Planner pages", "प्लॅनरची पाने")}
        onKeyDown={onKey}
        className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:px-0"
      >
        {TABS.map((tb, i) => (
          <button
            key={tb.id}
            id={`tab-${tb.id}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls="preview-panel"
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={`shrink-0 rounded-t-[12px] px-4 pb-3 pt-3.5 text-left transition duration-200 sm:min-w-[11rem] ${
              i === active ? "bg-desk text-ink-900" : "bg-ink-900/[0.05] text-ink/75 hover:bg-ink-900/[0.09]"
            }`}
          >
            <span lang="mr" className="block text-[0.9375rem] font-bold leading-snug">
              {tb.label}
            </span>
            <span className={`block text-[0.75rem] font-semibold leading-snug ${i === active ? "text-saffron-deep" : "text-ink/55"}`}>
              {t(tb.en, tb.mr)}
            </span>
          </button>
        ))}
      </div>

      <div
        id="preview-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab.id}`}
        className="-mx-5 bg-desk px-3 py-5 sm:mx-0 sm:rounded-b-[14px] sm:rounded-tr-[14px] sm:p-8"
      >
        <PageView id={tab.id} />
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => setZoomed(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink-900 px-5 text-[0.9375rem] font-bold text-cream transition hover:bg-navy-soft"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4M8.5 6v5M6 8.5h5" />
            </svg>
            {t("Zoom in on the full page", "मोठे करून पूर्ण पान पाहा")}
          </button>
        </div>
      </div>

      {zoomed && <ZoomModal id={tab.id} title={tab.label} onClose={() => setZoomed(false)} />}

      <p className="mt-4 text-center text-[0.8125rem] text-ink/60">
        {t(
          "Interactive preview of the actual Marathi planner structure. Layout simplified for the web.",
          "मराठी प्लॅनरच्या प्रत्यक्ष रचनेची झलक. वेबसाठी मांडणी थोडी सोपी केली आहे.",
        )}
      </p>

      <InlineCta
        className="mt-10"
        note={t("Pages like these, yours to download and print today.", "अशी पाने, आजच डाउनलोड करून प्रिंट करा.")}
      />
    </Section>
  );
}
