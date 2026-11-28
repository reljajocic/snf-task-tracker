-- 1) A video on a shoot day can go back to Script when someone picks it. Being put on a shoot day still means
--    the script is done (Script → Shoot), but only at that moment, not on every later save.
-- 2) Faster reads, same rules. Loading the video list checked three side tables row by row (each video's
--    client, people and shoot day): the "write" policies were FOR ALL, so they applied to reads too and ran a
--    function for every row, and clients ran can_view_client per row. Reads now go through the set-based
--    helpers (computed once per query); writes keep their old checks, split per command.

create or replace function public.tasks_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null then
    select client_id, project_id into new.client_id, new.project_id
    from public.tasks where id = new.parent_id;
    new.kind := 'subtask';
  end if;

  if new.project_id is not null then
    select client_id into new.client_id from public.projects where id = new.project_id;
  end if;

  if new.kind = 'video' then
    new.phase := coalesce(new.phase, 0);
    new.shot_status := coalesce(new.shot_status, 'to_shoot');
    if tg_op = 'UPDATE' and old.dropped_at is not null and new.dropped_at is not null
       and new.status is distinct from old.status and new.status <> 'done' then
      new.dropped_at := null;  -- reopened from the board
    end if;
  end if;

  if new.kind = 'video' and new.dropped_at is not null then
    new.status := 'done';
    new.published_at := null;
  elsif new.kind = 'video' then
    if tg_op = 'INSERT' or new.phase is distinct from old.phase then
      -- Phase drives status: revision waits on the client, published is done.
      if new.phase = 3 then
        new.status := 'waiting_client';
      elsif new.phase = 5 then
        new.status := 'done';
        new.published_at := coalesce(new.published_at, (now() at time zone 'Europe/Belgrade')::date);
      elsif tg_op = 'UPDATE' and new.status in ('waiting_client', 'done') then
        new.status := 'in_progress';
      end if;
    elsif new.status is distinct from old.status and new.status = 'done' and new.phase < 5 then
      -- Closing a video from the board means it's out.
      new.phase := 5;
      new.published_at := coalesce(new.published_at, (now() at time zone 'Europe/Belgrade')::date);
    end if;
    if new.phase < 5 then
      new.published_at := null;
    end if;
    -- Being put on a shoot day means the script is done (only when it's put there, so Script can be picked later).
    if new.shoot_id is not null and new.phase = 0
       and (tg_op = 'INSERT' or new.shoot_id is distinct from old.shoot_id) then
      new.phase := 1;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
    new.status_changed_at := now();
    if new.status = 'done' then new.completed_at := now(); end if;
  else
    if (new.client_id is distinct from old.client_id or new.project_id is distinct from old.project_id)
       and (select auth.uid()) is not null
       and not public.can_create_task_in(new.client_id, new.project_id) then
      raise exception 'Not allowed to move this task to that client or project';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
    if new.status is distinct from old.status then
      new.status_changed_at := now();
      new.completed_at := case when new.status = 'done' then now() else null end;
    end if;
  end if;
  return new;
end;
$$;

-- clients: the same rule (can_view_client), worked out once for the few clients instead of per joined row.
drop policy "clients: read" on public.clients;
create policy "clients: read" on public.clients for select to authenticated
  using (id in (select public.my_client_ids()));

-- shoot_days: reads were already covered by "read" (the client team is among my_client_ids).
drop policy "shoot_days: write" on public.shoot_days;
create policy "shoot_days: create" on public.shoot_days for insert to authenticated with check (public.is_client_team(client_id));
create policy "shoot_days: update" on public.shoot_days for update to authenticated
  using (public.is_client_team(client_id)) with check (public.is_client_team(client_id));
create policy "shoot_days: delete" on public.shoot_days for delete to authenticated using (public.is_client_team(client_id));

-- task_assignees: whoever can edit a task also sees it, so "read" (my_task_ids) already covered them.
drop policy "task_assignees: write" on public.task_assignees;
create policy "task_assignees: create" on public.task_assignees for insert to authenticated with check (public.can_edit_task(task_id));
create policy "task_assignees: update" on public.task_assignees for update to authenticated
  using (public.can_edit_task(task_id)) with check (public.can_edit_task(task_id));
create policy "task_assignees: delete" on public.task_assignees for delete to authenticated using (public.can_edit_task(task_id));
