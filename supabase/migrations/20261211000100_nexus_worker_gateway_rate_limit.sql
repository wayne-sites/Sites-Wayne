-- Shared, atomic quotas for bearer-authenticated Nexus worker gateway actions.
-- The Edge Function sends only the SHA-256 credential hash; raw worker tokens
-- are never persisted in this table or included in the audit metadata.
begin;

create table public.nexus_worker_rate_limits (
  credential_hash text not null check (credential_hash ~ '^[0-9a-f]{64}$'),
  action text not null check (action in ('heartbeat', 'claim', 'finish')),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 1),
  updated_at timestamptz not null default now(),
  primary key (credential_hash, action)
);

alter table public.nexus_worker_rate_limits enable row level security;
revoke all on table public.nexus_worker_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.nexus_worker_rate_limits to service_role;
grant select on table public.nexus_worker_credentials to service_role;

create or replace function public.nexus_consume_worker_rate_limit(
  p_credential_hash text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
) returns table (
  allowed boolean,
  retry_after_seconds integer,
  request_count integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_window_started_at timestamptz;
  v_request_count integer;
  v_window_interval interval;
begin
  if p_credential_hash is null or p_credential_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_worker_rate_limit_hash';
  end if;
  if p_action is null or p_action not in ('heartbeat', 'claim', 'finish') then
    raise exception 'invalid_worker_rate_limit_action';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'invalid_worker_rate_limit_limit';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_worker_rate_limit_window';
  end if;

  v_window_interval := pg_catalog.make_interval(secs => p_window_seconds);

  insert into public.nexus_worker_rate_limits as current_window (
    credential_hash,
    action,
    window_started_at,
    request_count,
    updated_at
  ) values (
    p_credential_hash,
    p_action,
    v_now,
    1,
    v_now
  )
  on conflict (credential_hash, action) do update
  set
    window_started_at = case
      when current_window.window_started_at <= v_now - v_window_interval then v_now
      else current_window.window_started_at
    end,
    request_count = case
      when current_window.window_started_at <= v_now - v_window_interval then 1
      else LEAST(current_window.request_count + 1, p_limit + 1)
    end,
    updated_at = v_now
  returning window_started_at, request_count
  into v_window_started_at, v_request_count;

  return query
  select
    v_request_count <= p_limit,
    GREATEST(
      1,
      pg_catalog.ceil(
        EXTRACT(epoch from (v_window_started_at + v_window_interval - v_now))
      )::integer
    ),
    v_request_count;
end;
$$;

revoke execute on function public.nexus_consume_worker_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.nexus_consume_worker_rate_limit(text, text, integer, integer)
  to service_role;


create or replace function public.nexus_worker_credential_is_active(
  p_token_hash text
) returns boolean
language sql
security invoker
set search_path = ''
as $
  select
    p_token_hash is not null
    and p_token_hash ~ '^[0-9a-f]{64}
  'Fixed-window atomic quotas for Nexus worker gateway actions; stores only credential hashes and action counters.';
comment on function public.nexus_consume_worker_rate_limit(text, text, integer, integer) is
  'Atomically consumes a per-worker, per-action request quota and returns allowed, retry_after_seconds and request_count. Service role only.';

commit;

    and exists (
      select 1
      from public.nexus_worker_credentials credential
      where credential.token_hash = p_token_hash
        and credential.revoked_at is null
    );
$;

revoke execute on function public.nexus_worker_credential_is_active(text)
  from public, anon, authenticated;
grant execute on function public.nexus_worker_credential_is_active(text)
  to service_role;

comment on table public.nexus_worker_rate_limits is
  'Fixed-window atomic quotas for Nexus worker gateway actions; stores only credential hashes and action counters.';
comment on function public.nexus_consume_worker_rate_limit(text, text, integer, integer) is
  'Atomically consumes a per-worker, per-action request quota and returns allowed, retry_after_seconds and request_count. Service role only.';

commit;
