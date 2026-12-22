"use client";

import { useTranslations } from "next-intl";
import { Glyph } from "@/components/ui/Glyph";

/** Call sheet for the day, generated from the shoot table: who comes at what time. */
export function CallTimes({ times }: { times: { time: string; name: string }[] }) {
  const t = useTranslations("shoots");
  if (!times.length) return null;
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-surf p-4">
      <div className="flex items-baseline gap-2">
        <span className="section-title text-[15px] leading-none">{t("callTimes")}</span>
        <span className="text-[13px] text-ink3">{t("callTimesAuto")}</span>
      </div>
      <div className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
        {times.map((r) => (
          <div key={r.time} className="flex items-baseline gap-4 border-t border-line py-2.5">
            <span className="display w-[52px] flex-none text-[15px] leading-none">{r.time}</span>
            <span className="min-w-0 truncate text-[15px] leading-none">{r.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Opens the script beside it in the teleprompter. */
export function PrompterButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("prompter");
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="inline-flex h-8 flex-none cursor-pointer items-center gap-2 self-start rounded-full border border-line2 px-3 text-[13px] font-medium text-ink max-lg:h-11 max-lg:px-3.5"
    >
      <Glyph name="prompter" size={15} />
      {t("open")}
    </button>
  );
}
