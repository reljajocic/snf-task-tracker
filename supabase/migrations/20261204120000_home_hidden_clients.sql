-- Home can leave out some clients' work: each person picks, for themselves, which clients they don't want to see
-- there (the work stays everywhere else). Personal, like reminders: only your own rows, only on clients you can see.
create table public.home_hidden_clients (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id  uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
alter table public.home_hidden_clients enable row level security;

create policy "home_hidden_clients: own, on visible clients" on public.home_hidden_clients for all to authenticated
  using (user_id = (select auth.uid()) and client_id in (select public.my_client_ids()))
  with check (user_id = (select auth.uid()) and client_id in (select public.my_client_ids()));

grant select, insert, delete on public.home_hidden_clients to authenticated;
