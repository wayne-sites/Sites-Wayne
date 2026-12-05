-- Correct message membership checks, consolidate overlapping content policies,
-- cache auth.uid() once per statement in RLS, and index unindexed foreign keys.

-- Keep privileged RPCs isolated from caller-controlled schema resolution.
alter function public.claim_builder_agent_job(text) set search_path to '';
alter function public.enqueue_builder_agent_job(uuid,text,text,jsonb,jsonb,jsonb,text,text,text,text) set search_path to '';
alter function public.get_builder_agent_job_status(uuid,text) set search_path to '';


-- Messages must be visible only to members of the message's own conversation.
alter policy "members read messages" on public.messages
  using (
    exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id
        and cm.user_id = (select auth.uid())
    )
  );

alter policy "members send messages" on public.messages
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = messages.conversation_id
        and cm.user_id = (select auth.uid())
    )
  );

-- Keep public/published reads and owner reads in one SELECT policy per table.
-- Split write permissions out of ALL policies so SELECT is not evaluated twice.
alter policy "published comments read" on public.comments
  using (
    status = 'published'::content_status
    or author_id = (select auth.uid())
  );
drop policy "authors manage comments" on public.comments;
create policy "authors insert comments" on public.comments
  for insert to public
  with check (author_id = (select auth.uid()));
create policy "authors update comments" on public.comments
  for update to public
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy "authors delete comments" on public.comments
  for delete to public
  using (author_id = (select auth.uid()));

alter policy "public communities read" on public.communities
  using (
    visibility = 'public'::text
    or owner_id = (select auth.uid())
  );
drop policy "owners manage communities" on public.communities;
create policy "owners insert communities" on public.communities
  for insert to public
  with check (owner_id = (select auth.uid()));
create policy "owners update communities" on public.communities
  for update to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "owners delete communities" on public.communities
  for delete to public
  using (owner_id = (select auth.uid()));

alter policy "published posts read" on public.posts
  using (
    (status = 'published'::content_status and visibility = 'public'::text)
    or author_id = (select auth.uid())
  );
drop policy "authors manage posts" on public.posts;
create policy "authors insert posts" on public.posts
  for insert to public
  with check (author_id = (select auth.uid()));
create policy "authors update posts" on public.posts
  for update to public
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy "authors delete posts" on public.posts
  for delete to public
  using (author_id = (select auth.uid()));

alter policy "published videos read" on public.videos
  using (
    status = 'published'::content_status
    or creator_id = (select auth.uid())
  );
drop policy "creators manage videos" on public.videos;
create policy "creators insert videos" on public.videos
  for insert to public
  with check (creator_id = (select auth.uid()));
create policy "creators update videos" on public.videos
  for update to public
  using (creator_id = (select auth.uid()))
  with check (creator_id = (select auth.uid()));
create policy "creators delete videos" on public.videos
  for delete to public
  using (creator_id = (select auth.uid()));

-- Convert remaining direct auth.uid() calls into initPlans without changing predicates.
do $$
declare
  p record;
  new_qual text;
  new_check text;
  statement text;
  changed_count integer := 0;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        (coalesce(qual, '') ilike '%auth.uid()%' and coalesce(qual, '') not ilike '%select auth.uid()%')
        or
        (coalesce(with_check, '') ilike '%auth.uid()%' and coalesce(with_check, '') not ilike '%select auth.uid()%')
      )
  loop
    new_qual := p.qual;
    new_check := p.with_check;

    if new_qual is not null and new_qual ilike '%auth.uid()%' and new_qual not ilike '%select auth.uid()%' then
      new_qual := replace(new_qual, 'auth.uid()', '(select auth.uid())');
    end if;
    if new_check is not null and new_check ilike '%auth.uid()%' and new_check not ilike '%select auth.uid()%' then
      new_check := replace(new_check, 'auth.uid()', '(select auth.uid())');
    end if;

    statement := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if new_qual is distinct from p.qual then
      statement := statement || format(' using (%s)', new_qual);
    end if;
    if new_check is distinct from p.with_check then
      statement := statement || format(' with check (%s)', new_check);
    end if;

    if new_qual is distinct from p.qual or new_check is distinct from p.with_check then
      execute statement;
      changed_count := changed_count + 1;
    end if;
  end loop;
  raise notice 'Optimized % RLS policies', changed_count;
end
$$;

-- Index each public-schema FK that has no valid, non-partial index with the FK
-- columns as its leading key columns. Names are deterministic and stay < 63 bytes.
do $$
declare
  fk record;
  column_list text;
  table_name text;
  index_name text;
  created_count integer := 0;
begin
  for fk in
    select c.oid, c.conrelid, c.conname, c.conkey, n.nspname, cl.relname
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
    join pg_class cl on cl.oid = c.conrelid
    where c.contype = 'f'
      and n.nspname = 'public'
      and not exists (
        select 1
        from pg_index i
        where i.indrelid = c.conrelid
          and i.indisvalid
          and i.indisready
          and i.indpred is null
          and i.indnkeyatts >= cardinality(c.conkey)
          and (
            select array_agg(k.attnum order by k.ord)
            from unnest(i.indkey::smallint[]) with ordinality k(attnum, ord)
            where k.ord <= cardinality(c.conkey)
          ) = c.conkey
      )
  loop
    select string_agg(format('%I', a.attname), ', ' order by k.ord)
      into column_list
    from unnest(fk.conkey) with ordinality k(attnum, ord)
    join pg_attribute a
      on a.attrelid = fk.conrelid
     and a.attnum = k.attnum;

    table_name := fk.relname;
    index_name := 'idx_fk_' || left(table_name, 30) || '_' || substr(md5(fk.conname), 1, 10);

    execute format(
      'create index if not exists %I on %I.%I (%s)',
      index_name,
      fk.nspname,
      fk.relname,
      column_list
    );
    created_count := created_count + 1;
  end loop;
  raise notice 'Created or verified % FK indexes', created_count;
end
$$;
