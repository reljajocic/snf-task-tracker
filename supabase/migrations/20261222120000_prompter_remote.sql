-- Teleprompter remote (Supabase Realtime, private channel "prompter:<user id>:<shoot id>"): a phone steers the
-- teleprompter open on a laptop. Only devices signed in to that same account can listen or send, whatever their role.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute $p$create policy "prompter: own devices read" on realtime.messages for select to authenticated
      using (realtime.topic() like 'prompter:' || (select auth.uid())::text || ':%')$p$;
    execute $p$create policy "prompter: own devices write" on realtime.messages for insert to authenticated
      with check (realtime.topic() like 'prompter:' || (select auth.uid())::text || ':%')$p$;
  end if;
end $$;
