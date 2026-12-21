import { IntentLink as Link } from "@/components/ui/IntentLink";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/PageHeader";
import { AdminDashboard } from "./AdminDashboard";
import { RowList, TaskCardMobile, TaskRow, TaskRowMobile, WaitingCard } from "@/components/tasks/rows";
import { Avatar } from "@/components/ui/Avatar";
import { Segmented } from "@/components/ui/Segmented";
import { requireProfile } from "@/lib/auth";
import { getShootDays, type ShootDay } from "@/lib/content";
import { getLookups, getTasks } from "@/lib/data";
import { ShootEvent } from "@/components/tasks/ShootEvent";
import { addDays, formatDate, formatShortDate, today as getToday, weekdayIndex } from "@/lib/dates";
import { byDue, taskOverdue, type Task } from "@/lib/tasks";
import { shortNames } from "@/lib/short-names";
import { createClient } from "@/lib/supabase/server";
import { HomeClientFilter } from "./HomeClientFilter";

// 1a / 1b. What Home shows: members their own tasks; a client's managers all of that client's work;
// the admin everything. "Mine / All" (for those who oversee) narrows the sections to their own.
export default async function HomePage({ searchParams }: PageProps<"/">) {
  if ((await requireProfile()).role === "admin") return <AdminDashboard />;
  const supabase = await createClient();
  const [{ scope }, me, tasks, lookups, t, allShoots, { data: hiddenRows }] = await Promise.all([
    searchParams,
    requireProfile(),
    getTasks(),
    getLookups(),
    getTranslations(),
    getShootDays({ from: getToday() }),
    // RLS: only the viewer's own choices.
    supabase.from("home_hidden_clients").select("client_id"),
  ]);
  // Clients this person chose not to see on Home: their tasks, shoots and counts are left out here only.
  const hidden = new Set((hiddenRows ?? []).map((r) => r.client_id));
  const shown = (clientId: string | null | undefined) => !clientId || !hidden.has(clientId);
  const today = getToday();
  // Admins and managers oversee others' work, so they land on "All"; members on "Mine".
  const managed = new Set(lookups.clients.filter((c) => c.canManage).map((c) => c.id));
  const isMine = (x: Task) => x.assignees.some((a) => a.id === me.id) || (!x.client && x.created_by === me.id);
  const visible = (lookups.me.isAdmin ? tasks : tasks.filter((x) => isMine(x) || (x.client !== null && managed.has(x.client.id)))).filter((x) => shown(x.client?.id));
  const oversees = lookups.me.isAdmin || managed.size > 0;
  const mineOnly = !oversees || scope === "mine";
  const scoped = mineOnly ? visible.filter(isMine) : visible;

  // Shoot days are work too: yours if you're on the crew, or the client is yours to run.
  const myShoots = allShoots.filter(
    (s) => shown(s.client?.id) && (lookups.me.isAdmin || s.crew.some((c) => c.id === me.id) || (!mineOnly && s.client !== null && managed.has(s.client.id))),
  );
  const shootsToday = myShoots.filter((s) => s.date === today);
  const shootLabel = t("shoots.shootDay");

  const lateAndToday = scoped
    .filter((x) => x.status !== "waiting_client" && x.due_date && x.due_date <= today)
    .sort(byDue);
  const nLate = lateAndToday.filter((x) => taskOverdue(x, today)).length;

  const weekEnd = addDays(today, 7);
  const week = scoped
    .filter((x) => x.status !== "waiting_client" && x.due_date && x.due_date > today && x.due_date <= weekEnd)
    .sort(byDue);
  const groups: { date: string; label: string; items: Task[]; shoots: ShootDay[] }[] = [];
  const groupFor = (d: string) => {
    let g = groups.find((g) => g.date === d);
    if (!g) {
      g = { date: d, label: `${t("weekday.long", { day: String(weekdayIndex(d)) })}, ${formatShortDate(d)}`, items: [], shoots: [] };
      groups.push(g);
    }
    return g;
  };
  for (const x of week) groupFor(x.due_date!).items.push(x);
  for (const s of myShoots.filter((s) => s.date > today && s.date <= weekEnd)) groupFor(s.date).shoots.push(s);
  groups.sort((a, b) => a.date.localeCompare(b.date));

  // Open tasks without a deadline would otherwise appear nowhere on Home.
  const noDeadline = scoped
    .filter((x) => x.status !== "waiting_client" && !x.due_date)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const waiting = scoped
    .filter((x) => x.status === "waiting_client")
    .sort((a, b) => a.status_changed_at.localeCompare(b.status_changed_at));

  // Team stats (everything this person oversees, regardless of the toggle).
  const people = lookups.people
    .map((p) => {
      const mine = visible.filter((x) => x.assignees.some((a) => a.id === p.id));
      const late = mine.filter((x) => x.status !== "waiting_client" && taskOverdue(x, today)).length;
      return { person: p, count: mine.length, late };
    })
    .filter((s) => s.count > 0 || s.person.id === me.id);

  const byClient = new Map<string, { id: string | null; name: string; count: number }>();
  for (const x of visible) {
    const key = x.client?.id ?? "personal";
    const name = x.client?.name ?? t("task.noClient");
    byClient.set(key, { id: x.client?.id ?? null, name, count: (byClient.get(key)?.count ?? 0) + 1 });
  }
  const clientStats = [...byClient.values()].sort((a, b) => b.count - a.count);
  const maxCount = Math.max(1, ...clientStats.map((c) => c.count));

  const toggle = [
    { key: "all", label: t("home.all"), href: "/?scope=all", active: !mineOnly },
    { key: "mine", label: t("home.mine"), href: "/?scope=mine", active: mineOnly },
  ];
  const filterClients = [...lookups.clients].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, name: c.name }));
  const clientFilter = filterClients.length > 1 ? <HomeClientFilter clients={filterClients} hidden={[...hidden]} /> : null;
  const eyebrow = `${t("weekday.long", { day: String(weekdayIndex(today)) })}, ${formatDate(today)}`;
  const lateSummary = t("home.lateSummary", { late: nLate, today: lateAndToday.length - nLate });

  const sectionTitle = (text: string) => <h2 className="section-title whitespace-nowrap text-[18px] leading-[1.1] lg:text-[20px]">{text}</h2>;
  const empty = (text: string) => <p className="rounded-lg border border-dashed border-line2 px-4 py-6 text-[14px] text-ink3">{text}</p>;

  // Rendered twice on desktop (beside Today at 3xl, after This week below it); the hidden one is display:none, so
  // tab order always follows what's on screen.
  const noDeadlineSection = (className: string) => noDeadline.length > 0 && (
    <section className={`flex-col gap-3.5 ${className}`}>
      <div className="flex items-baseline gap-3.5">
        {sectionTitle(t("home.noDeadline"))}
        <span className="whitespace-nowrap text-[13px] font-medium text-ink3">{t("home.noDeadlineHint")}</span>
      </div>
      <RowList>{noDeadline.map((x) => <TaskRow key={x.id} task={x} today={today} card />)}</RowList>
    </section>
  );

  return (
    <>
      <PageHeader title={t("home.title")} eyebrow={eyebrow} border phone="none" actions={oversees || clientFilter ? <span className="hidden items-center gap-3 lg:flex">{clientFilter}{oversees && <Segmented items={toggle} size="sm" />}</span> : undefined} />

      {/* Mobile */}
      <div className="flex flex-col gap-7 px-5 pb-[calc(120px+env(safe-area-inset-bottom))] pt-5 lg:hidden">
        {/* Small: "all" is what you usually want; "mine" is the occasional look. */}
        {(oversees || clientFilter) && (
          <span className="relative -mb-3 flex flex-wrap items-center gap-2.5 self-stretch">
            {oversees && <Segmented items={toggle} size="sm" />}
            {clientFilter}
          </span>
        )}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            {sectionTitle(t("home.todayLate"))}
            <span className="whitespace-nowrap text-[13px] font-semibold text-red-ink">{lateSummary}</span>
          </div>
          {shootsToday.map((s) => <ShootEvent key={s.id} shoot={s} label={shootLabel} />)}
          {lateAndToday.length
            ? lateAndToday.map((x) => <TaskCardMobile key={x.id} task={x} today={today} />)
            : !shootsToday.length && empty(t("home.nothingToday"))}
        </section>
        <section className="flex flex-col gap-3">
          {sectionTitle(t("home.thisWeek"))}
          {groups.length
            ? groups.map((g) => (
                <div key={g.date} className="flex flex-col gap-2">
                  <div className="eyebrow pt-1 text-[12px]">{g.label}</div>
                  {g.shoots.map((s) => <ShootEvent key={s.id} shoot={s} label={shootLabel} />)}
                  {g.items.map((x) => <TaskRowMobile key={x.id} task={x} today={today} />)}
                </div>
              ))
            : empty(t("home.nothingWeek"))}
        </section>
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            {sectionTitle(t("home.waiting"))}
            <span className="text-[13px] font-semibold text-ink3">{waiting.length}</span>
          </div>
          {waiting.length ? waiting.map((x) => <WaitingCard key={x.id} task={x} today={today} large />) : empty(t("home.nothingWaiting"))}
        </section>
        {noDeadline.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              {sectionTitle(t("home.noDeadline"))}
              <span className="text-[13px] font-semibold text-ink3">{noDeadline.length}</span>
            </div>
            {noDeadline.map((x) => <TaskRowMobile key={x.id} task={x} today={today} />)}
          </section>
        )}
        {/* Who has how much: useful, but not what you open the app for, so it comes after the work. */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            {sectionTitle(t("home.open"))}
            <span className="text-[13px] font-medium text-ink3">{t("home.wholeTeam")}</span>
          </div>
          <PeopleStats stats={people} compact />
          {clientStats.length > 0 && <div className="eyebrow pt-2">{t("home.perClient")}</div>}
          {clientStats.length > 0 && (
            <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surf px-4 py-1">
              {clientStats.map((c) => (
                <ClientStatRow key={c.name} id={c.id} className="-mx-4 flex min-h-11 items-center justify-between px-4 py-2.5 text-[15px] font-medium">
                  <span>{c.name}</span>
                  <span className="font-semibold">{c.count}</span>
                </ClientStatRow>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Desktop */}
      <div className="hidden grid-cols-[minmax(0,1fr)_300px] items-start gap-10 wide:grid-cols-[minmax(0,1fr)_340px] px-10 pb-12 pt-8 lg:grid">
        {/* Very wide screens: Today and No deadline on the left, This week beside them, so rows aren't 2000px long. */}
        <div className="flex flex-col gap-10 3xl:grid 3xl:grid-cols-2 3xl:items-start">
          <div className="flex flex-col gap-10">
          <section className="flex flex-col gap-3.5">
            <div className="flex items-baseline gap-3.5">
              {sectionTitle(t("home.todayLate"))}
              <span className="whitespace-nowrap text-[13px] font-semibold text-red-ink">{lateSummary}</span>
            </div>
            {shootsToday.map((s) => <ShootEvent key={s.id} shoot={s} label={shootLabel} />)}
            {lateAndToday.length ? (
              <RowList>{lateAndToday.map((x) => <TaskRow key={x.id} task={x} today={today} card />)}</RowList>
            ) : (
              !shootsToday.length && empty(t("home.nothingToday"))
            )}
          </section>
          {noDeadlineSection("hidden 3xl:flex")}
          </div>
          <section className="flex flex-col gap-3.5">
            <div className="flex items-baseline gap-3.5">
              {sectionTitle(t("home.thisWeek"))}
              <span className="whitespace-nowrap text-[13px] font-medium text-ink3">
                {t("home.weekRange", { from: formatShortDate(addDays(today, 1)), to: formatDate(weekEnd) })}
              </span>
            </div>
            {groups.length ? (
              <div className="flex flex-col gap-[18px]">
                {groups.map((g) => (
                  <div key={g.date} className="flex flex-col gap-2">
                    <div className="eyebrow text-[12px]">{g.label}</div>
                    {g.shoots.map((s) => <ShootEvent key={s.id} shoot={s} label={shootLabel} />)}
                    {g.items.length > 0 && <RowList>{g.items.map((x) => <TaskRow key={x.id} task={x} today={today} card />)}</RowList>}
                  </div>
                ))}
              </div>
            ) : (
              empty(t("home.nothingWeek"))
            )}
          </section>
          {noDeadlineSection("flex 3xl:hidden")}
        </div>

        <div className="flex flex-col gap-10">
          <section className="flex flex-col gap-3.5">
            <div className="flex items-baseline justify-between">
              {sectionTitle(t("home.waiting"))}
              <span className="text-[13px] font-semibold text-ink3">{waiting.length}</span>
            </div>
            {waiting.length ? (
              <div className="flex flex-col gap-2">{waiting.map((x) => <WaitingCard key={x.id} task={x} today={today} />)}</div>
            ) : (
              empty(t("home.nothingWaiting"))
            )}
          </section>
          <section className="flex flex-col gap-3.5">
            <div className="flex items-baseline justify-between">
              {sectionTitle(t("home.open"))}
              <span className="text-[13px] font-medium text-ink3">{t("home.wholeTeam")}</span>
            </div>
            <PeopleStats stats={people} />
            {clientStats.length > 0 && (
              <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surf px-4 py-1.5">
                {clientStats.map((c) => (
                  <ClientStatRow key={c.name} id={c.id} className="-mx-4 grid grid-cols-[110px_minmax(0,1fr)_24px] items-center gap-3 px-4 py-2">
                    <span className="truncate text-[14px] font-medium leading-tight">{c.name}</span>
                    <div className="h-1.5 overflow-hidden rounded-xs bg-chip">
                      <div className="h-full rounded-xs bg-ink3" style={{ width: `${(c.count / maxCount) * 100}%` }} />
                    </div>
                    <span className="text-right text-[14px] font-semibold">{c.count}</span>
                  </ClientStatRow>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

async function PeopleStats({
  stats,
  compact = false,
}: {
  stats: { person: { id: string; full_name: string; initials: string; avatar_bg: string; avatar_fg: string; avatar_url?: string | null }; count: number; late: number }[];
  compact?: boolean;
}) {
  const t = await getTranslations("home");
  const names = shortNames(stats.map((s) => s.person));
  return (
    // Phones: one row that slides sideways (three to a row cut the names to "Mar…"); desktop: a grid.
    <div className={compact ? "no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5" : "grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2.5"}>
      {stats.map(({ person, count, late }) => (
        <div key={person.id} className={`flex flex-col border border-line bg-surf ${compact ? "min-w-[120px] flex-none gap-3 rounded-lg p-3.5" : "gap-3.5 rounded-lg p-4"}`}>
          <div className="flex min-w-0 items-center gap-2">
            <Avatar person={person} size={compact ? 26 : 24} />
            <span className={`truncate font-medium text-ink2 ${compact ? "text-[15px]" : "text-[14px]"}`}>{names[person.id]}</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1.5">
            <span className={`display ${compact ? "text-[30px]" : "text-[40px]"} leading-[0.9]`}>{count}</span>
            <span className="whitespace-nowrap text-[13px] text-ink3">{late ? t("lateShort", { count: late }) : t("noLate")}</span>
          </div>
        </div>
      ))}
    </div>
  );
}


/** A client's row in the open-work-per-client list: the whole row leads to the client's page (tasks without a client stay plain). */
function ClientStatRow({ id, className, children }: { id: string | null; className: string; children: React.ReactNode }) {
  return id ? (
    <Link href={`/clients/${id}`} className={`${className} hover:bg-hover`}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}
