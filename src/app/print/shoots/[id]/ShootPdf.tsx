"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Glyph } from "@/components/ui/Glyph";
import { pageStarts } from "@/lib/shoot-pdf";

// A4 in mm, with the margins every page gets.
const PAGE = { w: 210, h: 297, x: 18, top: 16, bottom: 18 };
const PX = 96 / 25.4; // CSS px in a mm

/** Draws the document page by page (one canvas a page: phones refuse one as tall as the whole day). */
async function makePdf(paper: HTMLElement, name: string, footer: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf"), document.fonts.ready]);
  // Measured at full size: the preview on phones is zoomed out. Put back before anything is painted.
  const zoom = paper.style.zoom;
  paper.style.zoom = "1";
  const box = paper.getBoundingClientRect();
  const top = (r: DOMRect) => r.top - box.top;
  const blocks = [...paper.querySelectorAll("[data-start]")].map((el) => top(el.getBoundingClientRect()));
  const lines = [...paper.querySelectorAll("[data-lines]")].flatMap((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    // Not before the first line: its label stands beside it.
    return [...range.getClientRects()].slice(1).map((r) => top(r) - 2);
  });
  paper.style.zoom = zoom;

  const room = (PAGE.h - PAGE.top - PAGE.bottom) * PX;
  const starts = pageStarts(box.height, room, blocks, lines);
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  for (const [i, y] of starts.entries()) {
    const height = Math.min((starts[i + 1] ?? box.height) - y, room);
    const canvas = await html2canvas(paper, {
      scale: 2.5,
      backgroundColor: "#ffffff",
      windowWidth: 1000,
      y,
      height,
      onclone: (_, el) => {
        el.style.zoom = "1";
      },
    });
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", PAGE.x, PAGE.top, box.width / PX, height / PX);
    if (starts.length > 1) {
      pdf.setFontSize(9);
      pdf.setTextColor("#5e5a5c");
      // Loose sheets of two shoots don't get mixed up. (Only digits: the built-in font has no č, ć or đ.)
      pdf.text(footer, PAGE.x, PAGE.h - 9);
      pdf.text(`${i + 1} / ${starts.length}`, PAGE.w - PAGE.x, PAGE.h - 9, { align: "right" });
    }
  }
  pdf.setProperties({ title: name });
  return new File([pdf.output("blob")], `${name}.pdf`, { type: "application/pdf" });
}

/**
 * The shoot day on paper, with what can be done with it. The PDF is made as soon as the page opens, so "Send" can hand
 * it straight to WhatsApp or Viber: phones only allow that right after a tap, not once a file has been worked on.
 */
export function ShootPdf({ backHref, fileName, footer, scripts, children }: { backHref: string; fileName: string; /** The date, at the foot of each page when there are more. */ footer: string; /** Null when no video has a script. */ scripts: { on: boolean; href: string } | null; children: ReactNode }) {
  const t = useTranslations("shootPdf");
  const paper = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [switching, start] = useTransition();
  const [on, setOn] = useOptimistic(!!scripts?.on);
  const [attempt, setAttempt] = useState(0);
  // What was made, and from what: one made before the switch was flipped never counts.
  const version = `${!!scripts?.on} ${attempt}`;
  const [made, setMade] = useState<{ version: string; file: File | null } | null>(null);
  const done = !switching && made?.version === version ? made : null;
  const file = done?.file ?? null;
  const failed = !!done && !done.file;

  useEffect(() => {
    let gone = false;
    if (paper.current)
      makePdf(paper.current, fileName, footer).then(
        (result) => !gone && setMade({ version, file: result }),
        () => !gone && setMade({ version, file: null }),
      );
    return () => {
      gone = true;
    };
  }, [fileName, footer, version]);

  const canSend = !!file && !!navigator.canShare?.({ files: [file] });
  const send = () => file && navigator.share({ files: [file] }).catch(() => {}); // closed without sending
  const download = () => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  // The app's buttons in the paper's own colours: this page is light in both themes.
  const pill = "inline-flex h-10 cursor-pointer items-center justify-center whitespace-nowrap rounded-full px-5 text-[13px] font-medium uppercase tracking-[0.14em] text-[#1c1a1b] disabled:cursor-default disabled:opacity-60 max-sm:h-14 max-sm:flex-1 max-sm:px-2 max-sm:tracking-[0.08em]";
  const outline = `${pill} border border-[#1c1a1b]/30`;
  const solid = `${pill} bg-[#ea693a]`;

  return (
    <div className="min-h-svh bg-[#e9e7e1] pb-10 text-[#1c1a1b] print:bg-white print:p-0">
      <style>{`@page { size: A4; margin: ${PAGE.top}mm ${PAGE.x}mm ${PAGE.bottom}mm; } html, body { background: #fff !important; }`}</style>
      <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-x-5 gap-y-3 px-4 py-4 print:hidden">
        <a href={backHref} className="inline-flex min-h-11 items-center gap-1 text-[14px] font-medium text-[#5e5a5c] hover:text-[#1c1a1b]">
          <Glyph name="left" size={14} />
          {t("back")}
        </a>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {scripts && (
            <button
              type="button"
              role="switch"
              aria-checked={on}
              onClick={() =>
                start(() => {
                  setOn(!on);
                  router.replace(scripts.href, { scroll: false });
                })
              }
              className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 pr-3 text-[14px] font-medium max-sm:w-full"
            >
              <span aria-hidden className={`relative h-5 w-9 flex-none rounded-full transition-colors ${on ? "bg-[#ea693a]" : "bg-[#1c1a1b]/25"}`}>
                <span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
              </span>
              {t("withScripts")}
            </button>
          )}
          <button type="button" onClick={() => window.print()} className={`${outline} max-sm:hidden`}>
            {t("print")}
          </button>
          {canSend && (
            <button type="button" onClick={download} className={outline}>
              {t("download")}
            </button>
          )}
          <button type="button" disabled={!done} onClick={failed ? () => setAttempt(attempt + 1) : canSend ? send : download} className={solid}>
            {t(failed ? "again" : canSend ? "send" : file ? "download" : "making")}
          </button>
          <span role="status" className="sr-only">
            {file && t("ready")}
          </span>
        </div>
        {failed && (
          <p role="alert" className="w-full text-[14px] text-[#a32b1c]">
            {t("failed")}
          </p>
        )}
      </div>
      {/* Phones see the whole page zoomed out to their width; print and the PDF are full size. */}
      <div className="mx-auto w-[210mm] bg-white px-[18mm] py-[16mm] shadow-[0_2px_24px_rgb(47_45_46/0.14)] max-sm:w-[calc(100vw-24px)] max-sm:overflow-hidden max-sm:p-[4vw] print:m-0 print:w-auto print:p-0 print:shadow-none">
        <div ref={paper} className="w-[174mm] max-sm:[zoom:0.48] print:w-auto print:[zoom:1]">
          {children}
        </div>
      </div>
    </div>
  );
}
