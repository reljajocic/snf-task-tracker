"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { inputClass, selectClass } from "@/components/tasks/fields";
import { Button } from "@/components/ui/Button";
import type { Client } from "@/lib/clients";
import { SOCIAL_LABEL, SOCIAL_PLATFORMS, socialDisplay, socialUrl, type Social, type SocialPlatform } from "@/lib/socials";
import { updateClientContact } from "../actions";
import { ClampedText } from "./ClampedText";
import { Glyph } from "@/components/ui/Glyph";

type ContactClient = Pick<Client, "id" | "email" | "city" | "locations" | "drive_url" | "notes" | "socials">;

/** Contact details and notes. Managers change them right here (Edit turns the card into fields), no big form. */
export function ClientContact({ client, canManage, title }: { client: ContactClient; canManage: boolean; title: React.ReactNode }) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const rows: [string, React.ReactNode][] = [
    [t("clients.email"), client.email && <a href={`mailto:${client.email}`} className="hover:underline">{client.email}</a>],
    ...client.socials.map((so): [string, React.ReactNode] => [
      SOCIAL_LABEL[so.platform],
      <a key={so.handle} href={socialUrl(so)} target="_blank" rel="noreferrer" className="hover:underline">
        {socialDisplay(so)}
      </a>,
    ]),
    [t("clients.city"), client.city],
    [t("clients.locations"), client.locations.length ? client.locations.join(", ") : null],
  ];
  const shown = rows.filter(([, v]) => v);

  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        {title}
        {canManage && !editing && (shown.length > 0 || client.notes) && (
          <button
            ref={editButton}
            type="button"
            aria-label={t("clients.editContactLabel")}
            onClick={() => setEditing(true)}
            className="-mx-1.5 inline-flex cursor-pointer items-center px-1.5 text-[14px] font-medium text-ink2 hover:text-ink max-lg:min-h-11"
          >
            {t("clients.editContact")}
          </button>
        )}
      </div>
      {editing ? (
        <ContactEditor
          client={client}
          onDone={() => setEditing(false)}
        />
      ) : (
        <>
          {shown.length > 0 ? (
            <dl className="flex flex-col rounded-lg border border-line bg-surf px-4 py-1.5">
              {shown.map(([k, v], i) => (
                <div key={`${k}-${i}`} className="flex justify-between gap-4 py-2.5 text-[14px]">
                  <dt className="text-ink3">{k}</dt>
                  <dd className="min-w-0 truncate text-right text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          ) : canManage ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="cursor-pointer rounded-lg border border-dashed border-line2 px-4 py-4 text-left text-[14px] font-medium text-ink2 hover:bg-hover hover:text-ink"
            >
              {t("clients.addContact")}
            </button>
          ) : (
            <p className="rounded-lg border border-line bg-surf px-4 py-3 text-[14px] text-ink3">—</p>
          )}
          {client.notes && <ClampedText text={client.notes} />}
        </>
      )}
    </section>
  );
}

function ContactEditor({ client, onDone }: { client: ContactClient; onDone: () => void }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [error, setError] = useState<"badEmail" | "notAllowed" | "saveFailed" | null>(null);
  const [email, setEmail] = useState(client.email ?? "");
  const [city, setCity] = useState(client.city ?? "");
  const [locations, setLocations] = useState(client.locations.join(", "));
  const [drive, setDrive] = useState(client.drive_url ?? "");
  const [notes, setNotes] = useState(client.notes ?? "");
  // Instagram and TikTok are there to fill in even when empty; other networks show only when the client has them.
  const [socials, setSocials] = useState<Social[]>(() => {
    const list = [...client.socials];
    for (const p of ["instagram", "tiktok"] as const) if (!list.some((s) => s.platform === p)) list.push({ platform: p, handle: "" });
    return list;
  });
  const setSocial = (i: number, patch: Partial<Social>) => setSocials((cur) => cur.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const dirty =
    email !== (client.email ?? "") ||
    city !== (client.city ?? "") ||
    locations !== client.locations.join(", ") ||
    drive !== (client.drive_url ?? "") ||
    notes !== (client.notes ?? "") ||
    JSON.stringify(socials.filter((s) => s.handle.trim())) !== JSON.stringify(client.socials);

  const save = () =>
    start(async () => {
      const res = await updateClientContact(client.id, { email, city, locations, drive_url: drive, notes, socials });
      if (res.error) setError(res.error);
      else onDone();
    });

  const label = "text-[13px] font-medium text-ink3";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        // Esc closes only while nothing has been changed, so a stray key never throws away typed notes.
        if (e.key === "Escape" && !dirty) onDone();
      }}
      className="flex flex-col gap-3.5 rounded-lg border border-line2 bg-surf p-4"
    >
      <label className="flex flex-col gap-1.5">
        <span className={label}>{t("clients.email")}</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus className={inputClass} />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className={label}>{t("clientForm.socials")}</span>
        {socials.map((s, i) => (
          <div key={i} className="flex gap-2">
            <select
              value={s.platform}
              onChange={(e) => setSocial(i, { platform: e.target.value as SocialPlatform })}
              aria-label={t("clientForm.socialNetwork")}
              className={`${selectClass} h-[42px] w-[112px] flex-none sm:w-[140px]`}
            >
              {SOCIAL_PLATFORMS.map((p) => <option key={p} value={p}>{SOCIAL_LABEL[p]}</option>)}
            </select>
            <input
              value={s.handle}
              onChange={(e) => setSocial(i, { handle: e.target.value })}
              placeholder={t("clientForm.socialHandle")}
              aria-label={`${SOCIAL_LABEL[s.platform]}, ${t("clientForm.socialHandle")}`}
              className={`${inputClass} min-w-0 flex-1`}
            />
            <button
              type="button"
              aria-label={t("clientForm.socialRemove")}
              onClick={() => setSocials((cur) => cur.filter((_, j) => j !== i))}
              className="grid h-[42px] w-10 flex-none cursor-pointer place-items-center rounded-md text-ink3 hover:text-red-ink max-lg:h-11"
            >
              <Glyph name="close" size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setSocials((cur) => [...cur, { platform: "tiktok", handle: "" }])}
          className="-mx-1.5 inline-flex cursor-pointer items-center self-start px-1.5 text-[13px] font-medium text-ink2 hover:text-ink max-lg:min-h-11"
        >
          {t("clientForm.socialAdd")}
        </button>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={label}>{t("clients.city")}</span>
        <input value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>{t("clients.locations")}</span>
        <input value={locations} onChange={(e) => setLocations(e.target.value)} className={inputClass} />
        <span className="text-[12px] text-ink3">{t("clientForm.locationsHint")}</span>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>{t("clientForm.drive")}</span>
        <input value={drive} onChange={(e) => setDrive(e.target.value)} placeholder="drive.google.com/…" className={inputClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={label}>{t("clients.notes")}</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={6}
          className="resize-y rounded-md border border-line2 bg-transparent px-3 py-2.5 text-[14px] leading-relaxed text-ink outline-none focus:border-accent"
        />
      </label>
      {error && <p role="alert" className="text-[13px] text-red-ink">{t(`clients.contactError.${error}`)}</p>}
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} className="max-lg:h-11">
          {t("common.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={pending} className="max-lg:h-11">
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
