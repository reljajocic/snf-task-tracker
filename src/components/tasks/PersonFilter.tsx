"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import type { Person } from "@/lib/tasks";
import { Glyph } from "@/components/ui/Glyph";

/** "Everyone ▾" — pick one person's work; searchable, so it scales as the team grows. */
export function PersonFilter({ people, value, hrefFor }: { people: Person[]; value: string | null; hrefFor: Record<string, string> }) {
  const t = useTranslations("kanban");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const current = people.find((p) => p.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const shown = people.filter((p) => norm(p.full_name).includes(norm(q.trim())));
  const item = "menu-item flex h-10 items-center gap-2.5 px-2.5 text-[14px] font-medium";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setQ("");
        }}
        className={`glass-chip flex h-[42px] cursor-pointer items-center gap-2.5 rounded-full border px-3 text-[14px] font-medium ${current ? "border-ink2 text-ink" : "border-line2 text-ink2"}`}
      >
        {current && <Avatar person={current} size={24} />}
        <span className="max-w-[160px] truncate">{current?.full_name ?? t("everyone")}</span>
        <Glyph name="down" size={14} className="text-ink3" />
      </button>
      {open && (
        <div className="absolute right-0 top-[50px] z-30 flex w-[280px] flex-col gap-1 menu menu-right bg-pop p-2">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("searchPeople")}
            className="mb-1 h-10 rounded-md border border-line2 bg-transparent px-3 text-[14px] text-ink outline-none focus:border-accent"
          />
          <div className="flex max-h-[320px] flex-col overflow-y-auto">
            {!q && (
              <Link href={hrefFor.all} onClick={() => setOpen(false)} className={`${item} ${!value ? "text-ink" : "text-ink2"}`}>
                <span className="grid size-6 place-items-center rounded-full border border-line2 text-[12px]">∗</span>
                {t("everyone")}
              </Link>
            )}
            {shown.map((p) => (
              <Link key={p.id} href={hrefFor[p.id]} onClick={() => setOpen(false)} className={`${item} ${value === p.id ? "bg-chip text-ink" : "text-ink2"}`}>
                <Avatar person={p} size={24} />
                <span className="truncate">{p.full_name}</span>
              </Link>
            ))}
            {q && !shown.length && <span className="px-2.5 py-2 text-[13px] text-ink3">{t("noPeople")}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
