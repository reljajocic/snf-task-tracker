"use client";

import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";

/** Long notes (content pillars…): the first three lines, and More when there is more. */
export function ClampedText({ text }: { text: string }) {
  const t = useTranslations("common");
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);

  return (
    <div className="flex flex-col items-start gap-1.5">
      <p ref={ref} className={`whitespace-pre-wrap text-[14px] leading-relaxed text-ink2 ${open ? "" : "line-clamp-3"}`}>
        {text}
      </p>
      {(long || open) && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="-my-2 inline-flex cursor-pointer items-center text-[14px] font-medium text-rust-ink hover:underline max-lg:min-h-11">
          {open ? t("showLess") : t("showMore")}
        </button>
      )}
    </div>
  );
}
