// Runs every migration in an in-memory Postgres (PGlite) with a minimal stand-in for
// Supabase's auth schema, then checks who can see and change what.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS = join(__dirname, "..", "migrations");

const ADMIN = "00000000-0000-0000-0000-00000000000a";
const MANAGER = "00000000-0000-0000-0000-00000000000b";
const MEMBER = "00000000-0000-0000-0000-00000000000c";
const OUTSIDER = "00000000-0000-0000-0000-00000000000d";
const C1 = "00000000-0000-0000-0000-0000000000c1";
const C2 = "00000000-0000-0000-0000-0000000000c2";

const db = new PGlite();

type Row = Record<string, unknown>;

/** Runs a query as the given user through RLS, like a request from the app would. */
async function as<T = Row>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.exec("set role authenticated");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

const titles = async (uid: string) =>
  (await as<{ title: string }>(uid, "select title from public.tasks order by title")).map(
    (r) => r.title,
  );

let P1: string;
let t1: string;
let t4: string;

beforeAll(async () => {
  await db.exec(`
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    -- Realtime: a channel's rules are checked by reading and writing this table with the topic set.
    create schema realtime;
    create table realtime.messages (id int generated always as identity, extension text);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as
      $$ select nullif(current_setting('realtime.topic', true), '') $$;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
  `);
  for (const file of readdirSync(MIGRATIONS).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  await db.exec(`
    insert into auth.users values
      ('${ADMIN}', 'admin@snf.test', '{"full_name":"Admin","role":"admin"}'),
      ('${MANAGER}', 'marko@snf.test', '{"full_name":"Marko"}'),
      ('${MEMBER}', 'uros@snf.test', '{"full_name":"Uroš","initials":"U"}'),
      ('${OUTSIDER}', 'other@snf.test', '{}');
    insert into public.clients (id, name) values ('${C1}', 'C1'), ('${C2}', 'C2');
    insert into public.client_members values
      ('${C1}', '${MANAGER}', 'manager', now()),
      ('${C1}', '${MEMBER}', 'member', now());
  `);

  [{ id: P1 }] = await as<{ id: string }>(
    MANAGER,
    "insert into public.projects (client_id, name) values ($1, 'P1') returning id",
    [C1],
  );
  await db.query("insert into public.project_members (project_id, user_id) values ($1, $2)", [
    P1,
    MEMBER,
  ]);
  [{ id: t1 }] = await as<{ id: string }>(
    MANAGER,
    "insert into public.tasks (title, project_id) values ('T1 assigned', $1) returning id",
    [P1],
  );
  await as(MANAGER, "insert into public.task_assignees (task_id, user_id) values ($1, $2)", [
    t1,
    MEMBER,
  ]);
  [{ id: t4 }] = await as<{ id: string }>(
    MANAGER,
    "insert into public.tasks (title, project_id) values ('T4 unassigned', $1) returning id",
    [P1],
  );
  await as(MANAGER, "insert into public.tasks (title, client_id) values ('T2 client only', $1)", [
    C1,
  ]);
  await as(MEMBER, "insert into public.tasks (title) values ('T3 personal')");
});

describe("profiles", () => {
  it("are created from invite metadata", async () => {
    const rows = await db.query<Row>("select email, role, initials from public.profiles order by email");
    expect(rows.rows).toContainEqual({ email: "admin@snf.test", role: "admin", initials: "A" });
    expect(rows.rows).toContainEqual({ email: "uros@snf.test", role: "user", initials: "U" });
  });

  it("can't be promoted by their owner", async () => {
    await expect(
      as(MEMBER, "update public.profiles set role = 'admin' where id = $1", [MEMBER]),
    ).rejects.toThrow(/Only an admin/);
    expect(
      await as(MEMBER, "update public.profiles set theme = 'light' where id = $1 returning theme", [MEMBER]),
    ).toEqual([{ theme: "light" }]);
  });
});

describe("task visibility", () => {
  it("admin sees everything, including personal tasks", async () => {
    expect(await titles(ADMIN)).toEqual(["T1 assigned", "T2 client only", "T3 personal", "T4 unassigned"]);
  });

  it("manager sees all of their client's tasks but not personal ones", async () => {
    expect(await titles(MANAGER)).toEqual(["T1 assigned", "T2 client only", "T4 unassigned"]);
  });

  it("client team members see all of the client's tasks and their own personal ones", async () => {
    expect(await titles(MEMBER)).toEqual(["T1 assigned", "T2 client only", "T3 personal", "T4 unassigned"]);
  });

  it("outsider sees nothing", async () => {
    expect(await titles(OUTSIDER)).toEqual([]);
  });
});

describe("task changes", () => {
  it("client team members create tasks for their clients, not for others", async () => {
    expect(
      await as(MEMBER, "insert into public.tasks (title, project_id) values ('Mine in P1', $1) returning client_id", [P1]),
    ).toEqual([{ client_id: C1 }]);
    expect(await as(MEMBER, "insert into public.tasks (title, client_id) values ('Client work', $1) returning title", [C1])).toEqual([
      { title: "Client work" },
    ]);
    await expect(
      as(MEMBER, "insert into public.tasks (title, client_id) values ('x', $1)", [C2]),
    ).rejects.toThrow(/row-level security/);
  });

  it("client team members edit any of the client's tasks", async () => {
    expect(
      await as(MEMBER, "update public.tasks set status = 'done' where id = $1 returning completed_at is not null as done", [t1]),
    ).toEqual([{ done: true }]);
    expect(await as(MEMBER, "update public.tasks set priority = 'high' where id = $1 returning priority", [t4])).toEqual([
      { priority: "high" },
    ]);
  });

  it("project-only members (not on the client team) see the project but edit only their own tasks", async () => {
    const PM = "00000000-0000-0000-0000-000000000099";
    await db.query("insert into auth.users values ($1, 'pm2@snf.test', '{}')", [PM]);
    await db.query("insert into public.project_members (project_id, user_id) values ($1, $2)", [P1, PM]);
    expect(await as(PM, "select title from public.tasks where id = $1", [t4])).toEqual([{ title: "T4 unassigned" }]);
    expect(await as(PM, "update public.tasks set title = 'x' where id = $1 returning id", [t4])).toEqual([]);
    expect(await as(PM, "select title from public.tasks where title = 'T2 client only'")).toEqual([]);
  });

  it("member can't move a task to a client they don't belong to", async () => {
    await expect(
      as(MEMBER, "update public.tasks set client_id = $2, project_id = null where id = $1", [t1, C2]),
    ).rejects.toThrow(/Not allowed to move/);
  });

  it("subtasks inherit client and project from the parent", async () => {
    expect(
      await as(MEMBER, "insert into public.tasks (title, parent_id) values ('sub', $1) returning kind, project_id", [t1]),
    ).toEqual([{ kind: "subtask", project_id: P1 }]);
  });
});

describe("comments", () => {
  it("anyone who sees the task can comment; others can't", async () => {
    expect(
      await as(MEMBER, "insert into public.task_comments (task_id, author_id, body) values ($1, $2, 'hi') returning body", [t4, MEMBER]),
    ).toEqual([{ body: "hi" }]);
    await expect(
      as(OUTSIDER, "insert into public.task_comments (task_id, author_id, body) values ($1, $2, 'hi')", [t4, OUTSIDER]),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("clients and projects", () => {
  it("the whole client team sees who is on the team; outsiders don't", async () => {
    const team = (uid: string) => as(uid, "select user_id from public.client_members where client_id = $1 order by role", [C1]);
    expect(await team(MEMBER)).toHaveLength(2);
    expect(await team(OUTSIDER)).toEqual([]);
    await expect(as(MEMBER, "insert into public.client_members (client_id, user_id, role) values ($1, $2, 'member')", [C1, OUTSIDER])).rejects.toThrow(
      /row-level security/,
    );
  });

  it("project members see the project's client without a client_members row", async () => {
    const OTHER = "00000000-0000-0000-0000-00000000000e";
    await db.query("insert into auth.users values ($1, 'pm@snf.test', '{}')", [OTHER]);
    expect(await as(OTHER, "select name from public.clients")).toEqual([]);
    await as(MANAGER, "insert into public.project_members (project_id, user_id) values ($1, $2)", [P1, OTHER]);
    expect(await as(OTHER, "select name from public.clients")).toEqual([{ name: "C1" }]);
  });

  it("anyone on the team opens a client and becomes its manager; managers run their client's team", async () => {
    const X = "00000000-0000-0000-0000-0000000000c9";
    await as(MEMBER, "insert into public.clients (id, name) values ($1, 'X')", [X]);
    expect(await as(MEMBER, "select role from public.client_members where client_id = $1 and user_id = $2", [X, MEMBER])).toEqual([
      { role: "manager" },
    ]);
    // Manager of X adds and removes people there…
    await as(MEMBER, "insert into public.client_members (client_id, user_id, role) values ($1, $2, 'member')", [X, OUTSIDER]);
    expect(await as(MEMBER, "delete from public.client_members where client_id = $1 and user_id = $2 returning user_id", [X, OUTSIDER])).toHaveLength(1);
    // …but not on a client where they're only a member.
    await expect(
      as(MEMBER, "insert into public.client_members (client_id, user_id, role) values ($1, $2, 'member')", [C1, OUTSIDER]),
    ).rejects.toThrow(/row-level security/);
    expect(await as(MEMBER, "delete from public.client_members where client_id = $1 and user_id = $2 returning user_id", [C1, MANAGER])).toEqual([]);
    // Members can't delete a client; its managers can.
    expect(await as(MEMBER, "delete from public.clients where id = $1 returning id", [C1])).toEqual([]);
    expect(await as(MEMBER, "delete from public.clients where id = $1 returning id", [X])).toHaveLength(1);
  });

  it("managers edit their clients, not others", async () => {
    expect(await as(MANAGER, "update public.clients set city = 'Beograd' where id = $1 returning city", [C1])).toEqual([
      { city: "Beograd" },
    ]);
    expect(await as(MANAGER, "update public.clients set city = 'x' where id = $1 returning id", [C2])).toEqual([]);
  });

  it("members can't create projects", async () => {
    await expect(
      as(MEMBER, "insert into public.projects (client_id, name) values ($1, 'X')", [C1]),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("content module", () => {
  it("phase drives status for videos", async () => {
    const [{ id }] = await as<{ id: string }>(
      MANAGER,
      "insert into public.tasks (title, kind, project_id) values ('Video A', 'video', $1) returning id",
      [P1],
    );
    const row = async () =>
      (await db.query<{ phase: number; status: string; published: boolean }>(
        "select phase, status, published_at is not null as published from public.tasks where id = $1",
        [id],
      )).rows[0];
    expect(await row()).toEqual({ phase: 0, status: "todo", published: false });
    await as(MANAGER, "update public.tasks set phase = 3 where id = $1", [id]);
    expect(await row()).toEqual({ phase: 3, status: "waiting_client", published: false });
    await as(MANAGER, "update public.tasks set phase = 4 where id = $1", [id]);
    expect(await row()).toEqual({ phase: 4, status: "in_progress", published: false });
    await as(MANAGER, "update public.tasks set phase = 5 where id = $1", [id]);
    expect(await row()).toEqual({ phase: 5, status: "done", published: true });
    await as(MANAGER, "update public.tasks set phase = 2 where id = $1", [id]);
    expect(await row()).toEqual({ phase: 2, status: "in_progress", published: false });
  });

  it("dropped videos are closed without being published, and reopen from the board", async () => {
    const [{ id }] = await as<{ id: string }>(
      MANAGER,
      "insert into public.tasks (title, kind, project_id, phase, dropped_at) values ('Idea', 'video', $1, 1, '2026-01-01') returning id",
      [P1],
    );
    const row = async () =>
      (await db.query("select phase, status, published_at, dropped_at is not null as dropped from public.tasks where id = $1", [id])).rows[0];
    expect(await row()).toEqual({ phase: 1, status: "done", published_at: null, dropped: true });
    await as(MANAGER, "update public.tasks set status = 'todo' where id = $1", [id]);
    expect(await row()).toEqual({ phase: 1, status: "todo", published_at: null, dropped: false });
  });

  it("shoot crew sees and marks videos of their shoot day", async () => {
    const CREW = "00000000-0000-0000-0000-00000000000f";
    await db.query("insert into auth.users values ($1, 'crew@snf.test', '{}')", [CREW]);
    const [{ id: shoot }] = await as<{ id: string }>(
      MANAGER,
      "insert into public.shoot_days (client_id, date) values ($1, '2026-10-02') returning id",
      [C1],
    );
    const [{ id: video }] = await as<{ id: string }>(
      MANAGER,
      "insert into public.tasks (title, kind, client_id, shoot_id, shoot_time) values ('On set', 'video', $1, $2, '20:00') returning id",
      [C1, shoot],
    );
    expect(await as(CREW, "select title from public.tasks where id = $1", [video])).toEqual([]);
    await expect(as(CREW, "select public.mark_shot($1, 'shot')", [video])).rejects.toThrow(/Not allowed/);

    await as(MANAGER, "insert into public.shoot_crew (shoot_id, user_id) values ($1, $2)", [shoot, CREW]);
    expect(await as(CREW, "select title, phase from public.tasks where id = $1", [video])).toEqual([{ title: "On set", phase: 1 }]);
    await as(CREW, "select public.mark_shot($1, 'shot')", [video]);
    expect((await db.query("select shot_status, phase from public.tasks where id = $1", [video])).rows).toEqual([
      { shot_status: "shot", phase: 2 },
    ]);
    // Crew can't otherwise edit the video.
    expect(await as(CREW, "update public.tasks set title = 'x' where id = $1 returning id", [video])).toEqual([]);
  });

  it("the client team creates shoot days; outsiders can't", async () => {
    expect(await as(MEMBER, "insert into public.shoot_days (client_id, date) values ($1, '2026-10-05') returning date", [C1])).toHaveLength(1);
    await expect(
      as(OUTSIDER, "insert into public.shoot_days (client_id, date) values ($1, '2026-10-05')", [C1]),
    ).rejects.toThrow(/row-level security/);
  });

  it("the client team reads, changes and removes shoot days; outsiders don't see or touch them", async () => {
    const [{ id }] = await as<{ id: string }>(MEMBER, "insert into public.shoot_days (client_id, date) values ($1, '2026-10-06') returning id", [C1]);
    expect(await as(MANAGER, "select id from public.shoot_days where id = $1", [id])).toHaveLength(1);
    expect(await as(OUTSIDER, "select id from public.shoot_days where id = $1", [id])).toEqual([]);
    expect(await as(OUTSIDER, "update public.shoot_days set location = 'x' where id = $1 returning id", [id])).toEqual([]);
    expect(await as(OUTSIDER, "delete from public.shoot_days where id = $1 returning id", [id])).toEqual([]);
    expect(await as(MEMBER, "update public.shoot_days set location = 'Studio' where id = $1 returning location", [id])).toEqual([{ location: "Studio" }]);
    expect(await as(MEMBER, "delete from public.shoot_days where id = $1 returning id", [id])).toHaveLength(1);
  });

  it("putting a video on a shoot day moves it out of Script, but Script can be picked again after", async () => {
    const [{ id: shoot }] = await as<{ id: string }>(MANAGER, "insert into public.shoot_days (client_id, date) values ($1, '2026-10-07') returning id", [C1]);
    const [{ id }] = await as<{ id: string }>(MANAGER, "insert into public.tasks (title, kind, client_id) values ('Rewrite me', 'video', $1) returning id", [C1]);
    const phase = async () => (await db.query<{ phase: number }>("select phase from public.tasks where id = $1", [id])).rows[0].phase;
    expect(await phase()).toBe(0);
    await as(MANAGER, "update public.tasks set shoot_id = $2 where id = $1", [id, shoot]);
    expect(await phase()).toBe(1);
    await as(MANAGER, "update public.tasks set phase = 0 where id = $1", [id]);
    expect(await phase()).toBe(0);
    await as(MANAGER, "update public.tasks set title = 'Rewritten' where id = $1", [id]);
    expect(await phase()).toBe(0);
  });
});

describe("app errors", () => {
  it("only the admin reads reported errors; nobody writes them through the API", async () => {
    await db.query("insert into public.app_errors (source, message) values ('server', 'boom')");
    expect(await as(ADMIN, "select message from public.app_errors")).toEqual([{ message: "boom" }]);
    expect(await as(MEMBER, "select message from public.app_errors")).toEqual([]);
    await expect(as(MEMBER, "insert into public.app_errors (source, message) values ('browser', 'x')")).rejects.toThrow(/permission denied|row-level security/);
  });
});

describe("api tokens", () => {
  it("people make, see and delete only their own AI keys", async () => {
    await as(MEMBER, "insert into public.api_tokens (name, token_hash) values ('Claude', 'h-member')");
    await expect(as(MEMBER, "insert into public.api_tokens (user_id, name, token_hash) values ($1, 'x', 'h-steal')", [MANAGER])).rejects.toThrow(
      /row-level security/,
    );
    expect(await as(MEMBER, "select name from public.api_tokens")).toEqual([{ name: "Claude" }]);
    expect(await as(MANAGER, "select name from public.api_tokens")).toEqual([]);
    expect(await as(ADMIN, "select name from public.api_tokens")).toEqual([]);
    await as(MANAGER, "delete from public.api_tokens where token_hash = 'h-member'");
    expect(await as(MEMBER, "select name from public.api_tokens")).toEqual([{ name: "Claude" }]);
    await expect(as(MEMBER, "update public.api_tokens set last_used_at = now()")).rejects.toThrow(/permission denied/);
    await as(MEMBER, "delete from public.api_tokens where token_hash = 'h-member'");
    expect(await as(MEMBER, "select name from public.api_tokens")).toEqual([]);
  });
});

describe("push subscriptions", () => {
  it("people see and remove only their own devices; a device goes to whoever turned it on last", async () => {
    await as(MEMBER, "select public.save_push_subscription('https://push.example/a', 'k', 'x')");
    await expect(as(MEMBER, "insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/b', 'k', 'x')")).rejects.toThrow(
      /permission denied/,
    );
    expect(await as(MEMBER, "select endpoint from public.push_subscriptions")).toEqual([{ endpoint: "https://push.example/a" }]);
    expect(await as(MANAGER, "select endpoint from public.push_subscriptions")).toEqual([]);
    expect(await as(ADMIN, "select endpoint from public.push_subscriptions")).toEqual([]);
    await as(MANAGER, "delete from public.push_subscriptions");
    expect(await as(MEMBER, "select endpoint from public.push_subscriptions")).toEqual([{ endpoint: "https://push.example/a" }]);
    await expect(as(MEMBER, "update public.push_subscriptions set user_id = $1", [MANAGER])).rejects.toThrow(/permission denied/);
    // The same phone, now signed in as someone else.
    await as(MANAGER, "select public.save_push_subscription('https://push.example/a', 'k2', 'x2')");
    expect(await as(MEMBER, "select endpoint from public.push_subscriptions")).toEqual([]);
    expect(await as(MANAGER, "select endpoint from public.push_subscriptions")).toEqual([{ endpoint: "https://push.example/a" }]);
    await expect(as(OUTSIDER, "select public.save_push_subscription('http://insecure', 'k', 'x')")).rejects.toThrow(/check constraint/);
    await as(MANAGER, "delete from public.push_subscriptions");
    expect(await as(MANAGER, "select endpoint from public.push_subscriptions")).toEqual([]);
  });
});

describe("clients hidden on Home", () => {
  it("each person hides clients for themselves, only clients they can see", async () => {
    await as(MEMBER, "insert into public.home_hidden_clients (client_id) values ($1)", [C1]);
    expect(await as(MEMBER, "select client_id from public.home_hidden_clients")).toEqual([{ client_id: C1 }]);
    // Nobody else sees or removes it.
    expect(await as(MANAGER, "select client_id from public.home_hidden_clients")).toEqual([]);
    expect(await as(ADMIN, "select client_id from public.home_hidden_clients")).toEqual([]);
    await as(MANAGER, "delete from public.home_hidden_clients");
    expect(await as(MEMBER, "select count(*)::int as n from public.home_hidden_clients")).toEqual([{ n: 1 }]);
    // Not on a client you can't see, and not for someone else.
    await expect(as(MEMBER, "insert into public.home_hidden_clients (client_id) values ($1)", [C2])).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "insert into public.home_hidden_clients (user_id, client_id) values ($1, $2)", [MANAGER, C1])).rejects.toThrow(/row-level security/);
    await as(MEMBER, "delete from public.home_hidden_clients");
    expect(await as(MEMBER, "select client_id from public.home_hidden_clients")).toEqual([]);
  });
});

describe("client reminders", () => {
  it("people keep their own reminders, only on clients they can see", async () => {
    await as(MEMBER, "insert into public.client_reminders (client_id, title, remind_on, repeat) values ($1, 'Send invoice', '2026-12-01', 'monthly')", [C1]);
    expect(await as(MEMBER, "select title, repeat from public.client_reminders")).toEqual([{ title: "Send invoice", repeat: "monthly" }]);
    // Someone else on the same client (even its manager, even an admin) doesn't see or touch them.
    expect(await as(MANAGER, "select title from public.client_reminders")).toEqual([]);
    expect(await as(ADMIN, "select title from public.client_reminders")).toEqual([]);
    await as(MANAGER, "delete from public.client_reminders");
    expect(await as(MEMBER, "select count(*)::int as n from public.client_reminders")).toEqual([{ n: 1 }]);
    // No reminders on a client you can't see, and none set up for someone else.
    await expect(as(MEMBER, "insert into public.client_reminders (client_id, title, remind_on) values ($1, 'x', '2026-12-01')", [C2])).rejects.toThrow(/row-level security/);
    await expect(
      as(MEMBER, "insert into public.client_reminders (client_id, user_id, title, remind_on) values ($1, $2, 'x', '2026-12-01')", [C1, MANAGER]),
    ).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "update public.client_reminders set user_id = $1", [MANAGER])).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "update public.client_reminders set client_id = $1", [C2])).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "insert into public.client_reminders (client_id, title, remind_on, repeat) values ($1, 'x', '2026-12-01', 'daily')", [C1])).rejects.toThrow(
      /check constraint/,
    );
    await as(MEMBER, "delete from public.client_reminders");
    expect(await as(MEMBER, "select title from public.client_reminders")).toEqual([]);
  });
});

describe("client docs", () => {
  it("the client's team writes them, whoever sees the client reads them, nobody else", async () => {
    const [{ id, created_by }] = await as<{ id: string; created_by: string }>(
      MEMBER,
      "insert into public.client_docs (client_id, title, body, created_by) values ($1, 'Brand', '# Tone', $2) returning id, created_by",
      [C1, MANAGER],
    );
    // Authorship is stamped by the database, not taken from the request.
    expect(created_by).toBe(MEMBER);
    expect(await as(MANAGER, "update public.client_docs set body = 'Calm' where id = $1 returning body, created_by, updated_by", [id])).toEqual([
      { body: "Calm", created_by: MEMBER, updated_by: MANAGER },
    ]);
    expect(await as(ADMIN, "select title from public.client_docs")).toEqual([{ title: "Brand" }]);
    // An outsider sees and changes nothing, and nobody writes docs on a client they're not on.
    expect(await as(OUTSIDER, "select title from public.client_docs")).toEqual([]);
    expect(await as(OUTSIDER, "update public.client_docs set title = 'x' returning id")).toEqual([]);
    await expect(as(OUTSIDER, "insert into public.client_docs (client_id, title) values ($1, 'x')", [C1])).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "insert into public.client_docs (client_id, title) values ($1, 'x')", [C2])).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "update public.client_docs set client_id = $1", [C2])).rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, "insert into public.client_docs (client_id, title) values ($1, '  ')", [C1])).rejects.toThrow(/check constraint/);
    // Someone on one of the client's tasks (not its team) reads them but can't edit or delete.
    await db.query("insert into public.task_assignees (task_id, user_id) values ($1, $2)", [t4, OUTSIDER]);
    expect(await as(OUTSIDER, "select title from public.client_docs")).toEqual([{ title: "Brand" }]);
    expect(await as(OUTSIDER, "update public.client_docs set title = 'x' returning id")).toEqual([]);
    expect(await as(OUTSIDER, "delete from public.client_docs returning id")).toEqual([]);
    await db.query("delete from public.task_assignees where task_id = $1 and user_id = $2", [t4, OUTSIDER]);
    await as(MEMBER, "delete from public.client_docs where id = $1", [id]);
    expect(await as(ADMIN, "select title from public.client_docs")).toEqual([]);
  });
});

describe("client portal", () => {
  it("only managers configure the portal; nobody writes approvals through the API", async () => {
    await expect(as(MEMBER, "insert into public.client_portals (client_id, enabled) values ($1, true)", [C1])).rejects.toThrow(
      /row-level security/,
    );
    const [{ token }] = await as<{ token: string }>(
      MANAGER,
      "insert into public.client_portals (client_id, enabled) values ($1, true) returning token",
      [C1],
    );
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(await as(MEMBER, "select enabled from public.client_portals where client_id = $1", [C1])).toEqual([{ enabled: true }]);
    // Letting the client plan posting dates is off by default, and only a manager turns it on.
    expect(await as(MEMBER, "update public.client_portals set client_plans = true where client_id = $1 returning client_id", [C1])).toEqual([]);
    expect(await as(MANAGER, "update public.client_portals set client_plans = true where client_id = $1 returning client_plans", [C1])).toEqual([{ client_plans: true }]);
    await expect(
      as(MANAGER, "insert into public.approvals (task_id, kind, status, approver_name) values ($1, 'script', 'approved', 'x')", [t4]),
    ).rejects.toThrow(/permission denied|row-level security/);
  });

  it("versions belong to people who can edit the video", async () => {
    expect(
      await as(MANAGER, "insert into public.video_versions (task_id, version, url) values ($1, 1, 'https://x') returning version", [t4]),
    ).toEqual([{ version: 1 }]);
    await expect(
      as(OUTSIDER, "insert into public.video_versions (task_id, version, url) values ($1, 2, 'https://x')", [t4]),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("reshoots (return to ideas)", () => {
  const video = async (title: string, extra = "", params: unknown[] = []) =>
    (
      await as<{ id: string }>(
        MANAGER,
        `insert into public.tasks (title, kind, client_id${extra ? ", " + extra.split("=")[0] : ""}) values ($1, 'video', $2${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
        [title, C1, ...params],
      )
    )[0].id;
  let shootA: string;
  let filmed: string;
  let idea: string;

  beforeAll(async () => {
    [{ id: shootA }] = await as<{ id: string }>(
      MANAGER,
      "insert into public.shoot_days (client_id, date, location) values ($1, '2026-09-23', 'Liman') returning id",
      [C1],
    );
    filmed = await video("Reshoot me");
    await as(
      MANAGER,
      `update public.tasks set shoot_id = $2, shoot_time = '20:00', shoot_order = 3, on_camera = 'Djole', shot_status = 'shot', phase = 2,
         publish_date = '2026-10-20', due_date = '2026-10-19', script = '[{"label":"HOOK","text":"Zašto?"}]'::jsonb where id = $1`,
      [filmed, shootA],
    );
    idea = await video("Plain idea");
  });

  it("sends a filmed video back to ideas and keeps the attempt", async () => {
    await as(MANAGER, "select public.return_to_ideas($1, '  loš sagovornik ')", [filmed]);
    const [t] = await as(
      MANAGER,
      "select phase, status, shot_status, shoot_id, shoot_time, shoot_order, publish_date, due_date, on_camera, script from public.tasks where id = $1",
      [filmed],
    );
    expect(t).toEqual({
      phase: 0,
      status: "todo",
      shot_status: "to_shoot",
      shoot_id: null,
      shoot_time: null,
      shoot_order: null,
      publish_date: null,
      due_date: null,
      on_camera: "Djole",
      script: [{ label: "HOOK", text: "Zašto?" }],
    });
    expect(
      await as(
        MEMBER,
        "select shoot_id, to_char(shoot_date, 'YYYY-MM-DD') as shoot_date, location, shoot_time, on_camera, shot_status, to_char(publish_date, 'YYYY-MM-DD') as publish_date, reason, returned_by from public.video_shoot_history where task_id = $1",
        [filmed],
      ),
    ).toEqual([
      { shoot_id: shootA, shoot_date: "2026-09-23", location: "Liman", shoot_time: "20:00", on_camera: "Djole", shot_status: "shot", publish_date: "2026-10-20", reason: "loš sagovornik", returned_by: MANAGER },
    ]);
  });

  it("keeps the history when the video goes on a shoot day again", async () => {
    const [{ id: shootB }] = await as<{ id: string }>(
      MANAGER,
      "insert into public.shoot_days (client_id, date, location) values ($1, '2026-10-30', 'Promenada') returning id",
      [C1],
    );
    expect(await as(MANAGER, "update public.tasks set shoot_id = $2 where id = $1 returning phase, shoot_id", [filmed, shootB])).toEqual([
      { phase: 1, shoot_id: shootB },
    ]);
    expect(await as(MANAGER, "select reason from public.video_shoot_history where task_id = $1", [filmed])).toEqual([{ reason: "loš sagovornik" }]);
    // The shoot day the attempt was on can go; the record of it stays.
    await as(MANAGER, "update public.tasks set shoot_id = null where shoot_id = $1", [shootA]);
    await db.query("delete from public.shoot_days where id = $1", [shootA]);
    expect(await as(MANAGER, "select shoot_id, location from public.video_shoot_history where task_id = $1", [filmed])).toEqual([
      { shoot_id: null, location: "Liman" },
    ]);
  });

  it("leaves plain ideas alone", async () => {
    await expect(as(MANAGER, "select public.return_to_ideas($1, 'x')", [idea])).rejects.toThrow(/already an idea/);
    expect(await as(MANAGER, "select count(*)::int as n from public.video_shoot_history where task_id = $1", [idea])).toEqual([{ n: 0 }]);
    expect(await as(MANAGER, "select phase, shot_status, shoot_id from public.tasks where id = $1", [idea])).toEqual([
      { phase: 0, shot_status: "to_shoot", shoot_id: null },
    ]);
  });

  it("needs a reason, and only people who can edit the video can do it", async () => {
    await expect(as(MANAGER, "select public.return_to_ideas($1, '   ')", [filmed])).rejects.toThrow(/reason is required/);
    const [{ id: other }] = await as<{ id: string }>(
      ADMIN,
      "insert into public.tasks (title, kind, client_id, phase, shot_status) values ('Other client', 'video', $1, 2, 'shot') returning id",
      [C2],
    );
    await expect(as(MEMBER, "select public.return_to_ideas($1, 'x')", [other])).rejects.toThrow(/not found|Not allowed|row-level security/);
    await expect(as(OUTSIDER, "insert into public.video_shoot_history (task_id, reason) values ($1, 'x')", [other])).rejects.toThrow(
      /row-level security/,
    );
    expect(await as(ADMIN, "select count(*)::int as n from public.video_shoot_history where task_id = $1", [other])).toEqual([{ n: 0 }]);
  });

  it("history can't be rewritten through the API", async () => {
    await expect(as(MANAGER, "update public.video_shoot_history set reason = 'x'")).rejects.toThrow(/permission denied/);
    await expect(as(MANAGER, "delete from public.video_shoot_history")).rejects.toThrow(/permission denied/);
  });
});

describe("moodboards", () => {
  const el = (id: string, version: number, extra: Record<string, unknown> = {}) => ({ id, version, versionNonce: version * 10, index: `a${id}`, type: "rectangle", ...extra });
  let board: string;

  it("the client's team works on a project's board; outsiders can't see it", async () => {
    [{ id: board }] = await as<{ id: string }>(MEMBER, "insert into public.boards (project_id) values ($1) returning id", [P1]);
    expect(await as(MANAGER, "select client_access from public.boards where id = $1", [board])).toEqual([{ client_access: "none" }]);
    expect(await as(OUTSIDER, "select id from public.boards")).toEqual([]);
    await expect(as(OUTSIDER, "select public.board_merge($1, '[]'::jsonb)", [board])).rejects.toThrow(/not found|Not allowed/);
    await expect(as(OUTSIDER, "insert into public.boards (project_id) values ($1)", [P1])).rejects.toThrow(/row-level security|duplicate/);
  });

  it("saves merge per element: newer versions win, both people's new shapes stay", async () => {
    await as(MANAGER, "select public.board_merge($1, $2::jsonb)", [board, JSON.stringify([el("1", 1), el("2", 1)])]);
    // Two people at once: one moves shape 1 (v2), the other adds shape 3 and still has the old shape 1.
    await as(MEMBER, "select public.board_merge($1, $2::jsonb)", [board, JSON.stringify([el("1", 2, { x: 50 })])]);
    const [{ board_merge }] = await as<{ board_merge: { id: string; version: number; x?: number }[] }>(
      MANAGER,
      "select public.board_merge($1, $2::jsonb, $3::jsonb)",
      [board, JSON.stringify([el("1", 1), el("3", 1)]), JSON.stringify({ f1: { url: "https://x/f1.png", mimeType: "image/png" } })],
    );
    expect(board_merge.map((e) => [e.id, e.version, e.x ?? null])).toEqual([
      ["1", 2, 50],
      ["2", 1, null],
      ["3", 1, null],
    ]);
    // Deleting is a newer version with isDeleted, so it sticks.
    await as(MEMBER, "select public.board_merge($1, $2::jsonb)", [board, JSON.stringify([el("2", 5, { isDeleted: true })])]);
    expect(await as(MANAGER, "select elements->1->>'isDeleted' as d, files ? 'f1' as has_file from public.boards where id = $1", [board])).toEqual([
      { d: "true", has_file: true },
    ]);
  });

  it("a client has its own board: its team works on it, others don't see it, and a board belongs to one owner", async () => {
    const [{ id: cb }] = await as<{ id: string }>(MEMBER, "insert into public.boards (client_id) values ($1) returning id", [C1]);
    expect(await as(MANAGER, "select id from public.boards where client_id = $1", [C1])).toEqual([{ id: cb }]);
    await as(MANAGER, "select public.board_merge($1, $2::jsonb)", [cb, JSON.stringify([el("9", 1)])]);
    expect(await as(MEMBER, "select jsonb_array_length(elements) as n from public.boards where id = $1", [cb])).toEqual([{ n: 1 }]);
    // Not on the team: can't see it, save to it or make one.
    expect(await as(OUTSIDER, "select id from public.boards where client_id = $1", [C1])).toEqual([]);
    await expect(as(OUTSIDER, "select public.board_merge($1, '[]'::jsonb)", [cb])).rejects.toThrow(/not found|Not allowed/);
    await expect(as(MEMBER, "insert into public.boards (client_id) values ($1)", [C2])).rejects.toThrow(/row-level security/);
    // One board per client, and never both a client's and a project's.
    await expect(as(MANAGER, "insert into public.boards (client_id) values ($1)", [C1])).rejects.toThrow(/duplicate/);
    await expect(as(ADMIN, "insert into public.boards (client_id, project_id) values ($1, $2)", [C2, P1])).rejects.toThrow(/boards_one_owner/);
    await expect(as(ADMIN, "insert into public.boards default values")).rejects.toThrow(/boards_one_owner|row-level security/);
  });
});

describe("video editor and shooter", () => {
  it("the editor (and whoever films it) can open and change the video, even from outside the client's team", async () => {
    const [{ id: v }] = await as<{ id: string }>(
      ADMIN,
      "insert into public.tasks (title, kind, client_id, editor_id, shooter_id) values ('Edit me', 'video', $1, $2, $3) returning id",
      [C2, MEMBER, OUTSIDER],
    );
    expect(await as(MEMBER, "select title from public.tasks where id = $1", [v])).toEqual([{ title: "Edit me" }]);
    expect(await as(MEMBER, "update public.tasks set phase = 3 where id = $1 returning phase", [v])).toEqual([{ phase: 3 }]);
    expect(await as(OUTSIDER, "select title from public.tasks where id = $1", [v])).toEqual([{ title: "Edit me" }]);
    await as(ADMIN, "update public.tasks set editor_id = null, shooter_id = null where id = $1", [v]);
    expect(await as(MEMBER, "select title from public.tasks where id = $1", [v])).toEqual([]);
  });
});

describe("invoices", () => {
  const PARTNER = "00000000-0000-0000-0000-0000000000a1";
  let issuer: string;
  let buyer1: string;
  let buyer2: string;

  beforeAll(async () => {
    await db.exec(`
      select set_config('request.jwt.claim.sub', '', false);
      insert into auth.users values ('${PARTNER}', 'relja@snf.test', '{"full_name":"Relja"}');
      update public.profiles set is_partner = true where id = '${PARTNER}';
    `);
    [{ id: issuer }] = await as<{ id: string }>(PARTNER, "insert into public.invoice_issuers (name) values ('Marko PR') returning id");
    [{ id: buyer1 }] = await as<{ id: string }>(PARTNER, "insert into public.invoice_buyers (name, client_id) values ('C1 doo', $1) returning id", [C1]);
    [{ id: buyer2 }] = await as<{ id: string }>(PARTNER, "insert into public.invoice_buyers (name, client_id) values ('C2 doo', $1) returning id", [C2]);
  });

  const items = (price: number) => JSON.stringify([{ description: "Održavanje", quantity: 1, price }]);
  const draft = (uid: string, buyer: string, price = 100) =>
    as<{ id: string; client_id: string; total_rsd: string; seq: number | null }>(
      uid,
      "insert into public.invoices (issuer_id, buyer_id, items, issued_on) values ($1, $2, $3::jsonb, '2026-10-18') returning id, client_id, total_rsd, seq",
      [issuer, buyer, items(price)],
    );

  it("number on issue: next per issuer and year, then fixed; drafts have none", async () => {
    const [a] = await draft(PARTNER, buyer1);
    const [b] = await draft(PARTNER, buyer2);
    expect([a.seq, a.client_id]).toEqual([null, C1]);
    expect(await as(PARTNER, "update public.invoices set status = 'issued' where id = $1 returning year, seq", [b.id])).toEqual([{ year: 2026, seq: 1 }]);
    expect(await as(PARTNER, "update public.invoices set status = 'issued' where id = $1 returning year, seq", [a.id])).toEqual([{ year: 2026, seq: 2 }]);
    await expect(as(PARTNER, "update public.invoices set seq = 9 where id = $1", [a.id])).rejects.toThrow(/keeps its number/);
    // What was printed stays, even when the buyer's details change later.
    await as(PARTNER, "update public.invoice_buyers set name = 'C1 renamed' where id = $1", [buyer1]);
    expect(await as(PARTNER, "select buyer_snapshot->>'name' as name, issuer_snapshot->>'name' as issuer from public.invoices where id = $1", [a.id])).toEqual([
      { name: "C1 doo", issuer: "Marko PR" },
    ]);
    await expect(as(PARTNER, "update public.invoices set status = 'draft' where id = $1", [a.id])).rejects.toThrow(/back to a draft/);
    // Issued ones can't be deleted, only cancelled.
    expect(await as(PARTNER, "delete from public.invoices where id = $1 returning id", [a.id])).toEqual([]);
    expect(await as(PARTNER, "update public.invoices set status = 'cancelled' where id = $1 returning seq", [a.id])).toEqual([{ seq: 2 }]);
  });

  it("totals come from the items, in euros at the NBS rate", async () => {
    const [{ id }] = await draft(PARTNER, buyer1, 150);
    expect(
      await as(PARTNER, "update public.invoices set currency = 'EUR', eur_rate = 117.3883 where id = $1 returning total_rsd", [id]),
    ).toEqual([{ total_rsd: "17608.25" }]);
  });

  it("partners see everything; a client manager only once picked, and only that client's invoices", async () => {
    const [inv] = await draft(PARTNER, buyer1);
    await as(PARTNER, "insert into public.invoice_shares values ($1, $2, 50)", [inv.id, PARTNER]);
    await as(PARTNER, "insert into public.expenses (description, amount) values ('Knjigovođa', 4720)");

    const count = async (uid: string, table: string) =>
      Number((await as<{ n: string }>(uid, `select count(*) as n from public.${table}`))[0].n);
    expect(await count(PARTNER, "invoices")).toBeGreaterThan(0);
    expect(await count(MANAGER, "invoices")).toBe(0);

    // A manager can't let themselves in…
    await expect(
      as(MANAGER, "update public.client_members set sees_invoices = true where client_id = $1 and user_id = $2", [C1, MANAGER]),
    ).rejects.toThrow(/Only a partner/);
    await expect(as(MANAGER, "select public.set_sees_invoices($1, $2, true)", [C1, MANAGER])).rejects.toThrow(/Only a partner/);
    // …a partner can.
    await as(PARTNER, "select public.set_sees_invoices($1, $2, true)", [C1, MANAGER]);

    const seen = await as<{ client_id: string }>(MANAGER, "select distinct client_id from public.invoices");
    expect(seen).toEqual([{ client_id: C1 }]);
    expect(await count(MANAGER, "invoice_buyers")).toBe(1);
    expect(await count(MANAGER, "invoice_issuers")).toBe(1);
    expect(await count(MANAGER, "invoice_shares")).toBe(0);
    expect(await count(MANAGER, "expenses")).toBe(0);
    // Picked managers bill their own client, not others.
    expect((await draft(MANAGER, buyer1))[0].client_id).toBe(C1);
    await expect(draft(MANAGER, buyer2)).rejects.toThrow(/row-level security/);

    // Team members and outsiders see none of it, even when set on a member row.
    await db.exec("select set_config('request.jwt.claim.sub', '', false)");
    await db.query("update public.client_members set sees_invoices = true where client_id = $1 and user_id = $2", [C1, MEMBER]);
    for (const uid of [MEMBER, OUTSIDER]) {
      expect(await count(uid, "invoices")).toBe(0);
      expect(await count(uid, "expenses")).toBe(0);
    }
  });

  it("the issuer's signature: read by whoever prints its invoices, set only by partners", async () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    await as(PARTNER, "insert into public.invoice_signatures (issuer_id, image) values ($1, $2)", [issuer, png]);
    // MANAGER was picked for C1's invoices in the test above.
    expect(await as(MANAGER, "select image from public.invoice_signatures where issuer_id = $1", [issuer])).toEqual([{ image: png }]);
    expect(await as(MANAGER, "update public.invoice_signatures set image = $2 where issuer_id = $1 returning issuer_id", [issuer, png])).toEqual([]);
    for (const uid of [MEMBER, OUTSIDER]) expect(await as(uid, "select image from public.invoice_signatures")).toEqual([]);
    await expect(as(PARTNER, "update public.invoice_signatures set image = 'https://x' where issuer_id = $1", [issuer])).rejects.toThrow(/check constraint/);
  });

  it("nobody makes themselves a partner", async () => {
    await expect(as(MEMBER, "update public.profiles set is_partner = true where id = $1", [MEMBER])).rejects.toThrow(/Only an admin/);
  });
});

describe("people", () => {
  const FRIEND = "00000000-0000-0000-0000-0000000000f1";
  const FRIEND2 = "00000000-0000-0000-0000-0000000000f2";
  const names = async (uid: string) => (await as<{ full_name: string }>(uid, "select full_name from public.profiles order by full_name")).map((p) => p.full_name);

  beforeAll(async () => {
    await db.exec(`
      select set_config('request.jwt.claim.sub', '', false);
      insert into auth.users values
        ('${FRIEND}', 'friend@other.test', '{"full_name":"Friend"}'),
        ('${FRIEND2}', 'friend2@other.test', '{"full_name":"Friend partner"}');
    `);
  });

  it("someone on their own clients sees only themselves and whoever they work with", async () => {
    expect(await names(FRIEND)).toEqual(["Friend"]);
    // Their own client, with their own person on it.
    await as(FRIEND, "insert into public.clients (name) values ('Friend co')");
    const [{ id }] = await as<{ id: string }>(FRIEND, "select id from public.clients where name = 'Friend co'");
    await as(FRIEND, "insert into public.client_members (client_id, user_id, role) values ($1, $2, 'member')", [id, FRIEND2]);
    expect(await names(FRIEND)).toEqual(["Friend", "Friend partner"]);
    // The studio's people don't see them either.
    expect(await names(MEMBER)).not.toContain("Friend");
  });

  it("the team sees each other through shared clients; the admin and partners see everyone", async () => {
    expect(await names(MEMBER)).toEqual(expect.arrayContaining(["Marko", "Uroš"]));
    expect(await names(ADMIN)).toEqual(expect.arrayContaining(["Friend", "Marko", "Uroš"]));
    expect(await names("00000000-0000-0000-0000-0000000000a1")).toEqual(expect.arrayContaining(["Friend", "Marko"]));
  });
});

describe("deadlines", () => {
  it("a video's deadline moves with its posting date, unless the deadline is set in the same change", async () => {
    const [{ id }] = await as<{ id: string }>(
      ADMIN,
      "insert into public.tasks (title, kind, client_id, publish_date, due_date) values ('Moves', 'video', $1, '2026-10-20', '2026-10-18') returning id",
      [C1],
    );
    expect(await as(ADMIN, "update public.tasks set publish_date = '2026-10-22' where id = $1 returning due_date::text", [id])).toEqual([{ due_date: "2026-10-20" }]);
    expect(await as(ADMIN, "update public.tasks set publish_date = '2026-10-25', due_date = '2026-10-21' where id = $1 returning due_date::text", [id])).toEqual([
      { due_date: "2026-10-21" },
    ]);
    expect(await as(ADMIN, "update public.tasks set publish_date = null where id = $1 returning due_date::text", [id])).toEqual([{ due_date: "2026-10-21" }]);
  });
});

describe("subscriptions", () => {
  const PARTNER = "00000000-0000-0000-0000-0000000000a1";

  it("partners keep them; each month becomes a cost on its day, once; nobody else sees them", async () => {
    await as(PARTNER, "insert into public.subscriptions (name, amount, day_of_month, starts_on) values ('Higgsfield', 6000, 31, '2026-01-15')");
    expect(await as(PARTNER, "select public.post_subscriptions('2026-03-10') as n")).toEqual([{ n: 2 }]); // Jan 31, Feb 28
    expect(await as(PARTNER, "select public.post_subscriptions('2026-03-31') as n")).toEqual([{ n: 1 }]); // Mar 31, nothing doubled
    expect(
      (await as<{ d: string }>(PARTNER, "select spent_on::text as d from public.expenses where description = 'Higgsfield' order by 1")).map((r) => r.d),
    ).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(await as(MEMBER, "select name from public.subscriptions")).toEqual([]);
    await expect(as(MEMBER, "select public.post_subscriptions('2026-04-30')")).rejects.toThrow(/Only a partner/);
  });
});

describe("portal reports", () => {
  it("the client's managers publish a month's report; its team reads it; nobody else", async () => {
    await as(MANAGER, "insert into public.portal_reports (client_id, month, summary, published_at) values ($1, '2026-10', 'Dobar mesec.', now())", [C1]);
    expect(await as(MEMBER, "select summary from public.portal_reports where client_id = $1", [C1])).toEqual([{ summary: "Dobar mesec." }]);
    await expect(as(MEMBER, "update public.portal_reports set summary = 'x' where client_id = $1 returning 1", [C1])).resolves.toEqual([]);
    expect(await as(OUTSIDER, "select summary from public.portal_reports")).toEqual([]);
    await expect(as(MANAGER, "update public.tasks set post_url = 'javascript:alert(1)' where client_id = $1", [C1])).rejects.toThrow(/check constraint/);
  });
});

describe("instagram", () => {
  it("the team sees which account is connected and the numbers; nobody signed in can read a token", async () => {
    await db.exec("select set_config('request.jwt.claim.sub', '', false)");
    await db.query("insert into public.instagram_accounts (client_id, ig_user_id, username) values ($1, '1784', 'beric_satovi')", [C1]);
    await db.query("insert into public.instagram_tokens (client_id, access_token) values ($1, 'IGAA-secret')", [C1]);
    expect(await as(MEMBER, "select username from public.instagram_accounts")).toEqual([{ username: "beric_satovi" }]);
    expect(await as(OUTSIDER, "select username from public.instagram_accounts")).toEqual([]);
    for (const uid of [ADMIN, MANAGER, MEMBER]) await expect(as(uid, "select access_token from public.instagram_tokens")).rejects.toThrow(/permission denied/);
    await expect(as(MANAGER, "update public.instagram_accounts set username = 'x'")).rejects.toThrow(/permission denied/);
  });
});

describe("fast read rules", () => {
  // The read policies check sets worked out once per query; they must let through exactly what the
  // per-row helpers did, for everyone this file signed up (crew, partners, editors included).
  it("show each person the same tasks, people, shoots and task details as the per-row helpers", async () => {
    const ids = async (uid: string, sql: string, viaRls: boolean) => {
      if (viaRls) return (await as<{ id: string }>(uid, sql)).map((r) => r.id);
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
      return (await db.query<{ id: string }>(sql)).rows.map((r) => r.id);
    };
    const users = (await db.query<{ id: string }>("select id from public.profiles")).rows.map((r) => r.id);
    const cases: [string, string][] = [
      ["select id from public.tasks order by id",
       "select id from public.tasks t where public.task_visible(t.id, t.created_by, t.client_id, t.project_id) or public.is_shoot_crew(t.shoot_id) order by id"],
      ["select id from public.profiles order by id", "select id from public.profiles where public.can_see_person(id) order by id"],
      ["select id from public.shoot_days order by id",
       "select id from public.shoot_days where public.can_view_client(client_id) or public.is_shoot_crew(id) order by id"],
      ["select task_id || ':' || user_id as id from public.task_assignees order by 1",
       "select task_id || ':' || user_id as id from public.task_assignees where public.can_view_task(task_id) order by 1"],
      ["select id from public.approvals order by id", "select id from public.approvals where public.can_view_task(task_id) order by id"],
      ["select id from public.clients order by id", "select id from public.clients where public.can_view_client(id) order by id"],
    ];
    expect(users.length).toBeGreaterThan(4);
    for (const uid of users) {
      for (const [rls, helper] of cases) expect([uid, await ids(uid, rls, true)]).toEqual([uid, await ids(uid, helper, false)]);
    }
    await db.exec("select set_config('request.jwt.claim.sub', '', false)");
  });
});

describe("live channels", () => {
  /** Whether this person may listen to and send on a channel. */
  const channel = async (uid: string, topic: string) => {
    await db.query("select set_config('realtime.topic', $1, false)", [topic]);
    await db.exec("insert into realtime.messages (extension) values ('broadcast')");
    const read = (await as(uid, "select 1 from realtime.messages")).length > 0;
    const write = await as(uid, "insert into realtime.messages (extension) values ('broadcast')").then(
      () => true,
      () => false,
    );
    return { read, write };
  };
  const both = { read: true, write: true };
  const neither = { read: false, write: false };

  it("teleprompter remote: only the same account's devices", async () => {
    const topic = `prompter:${MANAGER}:${C1}`;
    expect(await channel(MANAGER, topic)).toEqual(both);
    for (const uid of [ADMIN, MEMBER, OUTSIDER]) expect(await channel(uid, topic)).toEqual(neither);
    expect(await channel(MEMBER, `prompter:${MEMBER}:${C1}`)).toEqual(both);
    // The account has to be the channel's own, not just mentioned in its name.
    expect(await channel(MEMBER, `prompter:${MANAGER}:${MEMBER}`)).toEqual(neither);
    expect(await channel(MEMBER, `other:${MEMBER}:${C1}`)).toEqual(neither);
  });
});
