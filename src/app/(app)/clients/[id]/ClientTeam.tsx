"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { selectClass } from "@/components/tasks/fields";
import { Avatar, AvatarStack } from "@/components/ui/Avatar";
import { ask } from "@/components/ui/Dialog";
import type { Person } from "@/lib/tasks";
import { setSeesInvoices } from "../../invoices/actions";
import { setClientMember } from "../actions";
import { Glyph } from "@/components/ui/Glyph";

type Member = Person & { role: "manager" | "member"; seesInvoices: boolean };

/** Who works on this client. Each person has one role picker (Manager, Member, or off the client) and adding someone
 *  is one pick; partners also tick which managers see invoices. Folded by default: changing it is rare. */
export function ClientTeam({ clientId, members, people, canManage, canPickInvoices }: { clientId: string; members: Member[]; people: Person[]; canManage: boolean; canPickInvoices: boolean }) {
  const t = useTranslations("clients");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (userId: string, role: "manager" | "member" | null) =>
    startTransition(async () => {
      const res = await setClientMember(clientId, userId, role);
      setError(res.error);
    });

  const toggleInvoices = (m: Member) =>
    startTransition(async () => {
      const res = await setSeesInvoices(clientId, m.id, !m.seesInvoices);
      setError(res.error);
    });

  const sorted = [...members].sort((a, b) => (a.role === b.role ? a.full_name.localeCompare(b.full_name) : a.role === "manager" ? -1 : 1));
  const available = people.filter((p) => !members.some((m) => m.id === p.id));

  return (
    <details className="group flex flex-col">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 max-lg:min-h-11 [&::-webkit-details-marker]:hidden">
        <span role="heading" aria-level={2} className="section-title text-[18px] leading-[1.1] lg:text-[20px]">{t("team")}</span>
        <span className="flex items-center gap-2.5">
          <AvatarStack people={sorted} size={26} />
          <Glyph name="down" size={16} className="text-ink3 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="mt-3.5 flex flex-col gap-3">
        <ul className="flex flex-col rounded-lg border border-line bg-surf px-4 py-1">
          {sorted.map((m) => {
            const invoices = m.role === "manager" && (canPickInvoices || m.seesInvoices);
            return (
              <li key={m.id} className="flex items-center gap-3 py-2">
                <Avatar person={m} size={28} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14px] font-medium">{m.full_name}</span>
                  {invoices &&
                    (canPickInvoices ? (
                      <label title={t("invoicesHint")} className="flex cursor-pointer items-center gap-1.5 self-start pr-2 text-[12px] text-ink2 max-lg:min-h-11">
                        <input type="checkbox" checked={m.seesInvoices} disabled={pending} onChange={() => toggleInvoices(m)} className="size-3.5 cursor-pointer accent-[var(--accent)]" />
                        {t("seesInvoices")}
                      </label>
                    ) : (
                      <span className="text-[12px] text-ink3">{t("seesInvoices")}</span>
                    ))}
                </span>
                {canManage ? (
                  <select
                    value={m.role}
                    disabled={pending}
                    aria-label={t("roleOf", { name: m.full_name })}
                    onChange={async (e) => {
                      const v = e.target.value;
                      if (v !== "remove") return run(m.id, v as "manager" | "member");
                      // Taking someone off the client cuts their access, so it asks first.
                      if (await ask({ title: t("removeFromClient"), body: t("removeConfirm", { name: m.full_name }), confirm: t("remove"), danger: true })) run(m.id, null);
                    }}
                    className={`${selectClass} w-[124px] flex-none max-lg:h-11`}
                  >
                    <option value="manager">{t("manager")}</option>
                    <option value="member">{t("member")}</option>
                    <option value="remove">{t("removeFromClient")}</option>
                  </select>
                ) : (
                  <span className={`flex-none text-[13px] font-medium ${m.role === "manager" ? "text-ink" : "text-ink3"}`}>
                    {m.role === "manager" ? t("manager") : t("member")}
                  </span>
                )}
              </li>
            );
          })}
          {!members.length && <li className="py-3 text-[14px] text-ink3">{t("noTeam")}</li>}
        </ul>
        {canManage && available.length > 0 && (
          // One pick adds the person as a member; their role can be changed on their row.
          <select
            value=""
            disabled={pending}
            aria-label={t("addPerson")}
            onChange={(e) => e.target.value && run(e.target.value, "member")}
            className={`${selectClass} h-10 w-full text-ink2 max-lg:h-11`}
          >
            <option value="">{t("addPersonPick")}</option>
            {available.map((p) => (
              <option key={p.id} value={p.id}>{p.full_name}</option>
            ))}
          </select>
        )}
        <p className="text-[13px] leading-snug text-ink3">{t("teamHint")}</p>
        {error && <p role="alert" className="text-[13px] text-red-ink">{error}</p>}
      </div>
    </details>
  );
}
