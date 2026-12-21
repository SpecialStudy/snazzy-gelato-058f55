-- ---------------------------------------------------------------------------
-- Android push notifications
-- ---------------------------------------------------------------------------
-- The mobile client registers its FCM registration token through a
-- SECURITY DEFINER RPC. Direct INSERT/UPDATE on push_tokens is intentionally
-- disabled: a token is device-scoped, and a shared device must be able to move
-- the token to the user who is currently signed in without letting a caller
-- edit arbitrary rows.
--
-- Delivery itself happens outside the database: a Supabase Database Webhook
-- posts new public.notifications rows to /api/push/dispatch. See
-- docs/features/push-notifications.md.
-- ---------------------------------------------------------------------------

-- Defense in depth for tokens inserted before this migration.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'push_tokens_token_length_check'
      and conrelid = 'public.push_tokens'::regclass
  ) then
    alter table public.push_tokens
      add constraint push_tokens_token_length_check
      check (char_length(token) between 10 and 4096);
  end if;
end $$;

-- Registration goes through register_push_token(); unregistering through
-- unregister_push_token(). SELECT/DELETE remain available to the owner.
drop policy if exists push_tokens_insert on public.push_tokens;
drop policy if exists push_tokens_update on public.push_tokens;

create or replace function public.register_push_token(
  p_token text,
  p_platform text default 'android',
  p_device_name text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text := btrim(p_token);
  v_device_name text := nullif(btrim(p_device_name), '');
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'FORBIDDEN';
  end if;

  -- Android is the only supported client today. Keep this explicit so adding
  -- iOS/Web later requires a deliberate server-side change.
  if p_platform is distinct from 'android' then
    raise exception 'INVALID_PLATFORM';
  end if;

  if v_token is null
     or char_length(v_token) < 10
     or char_length(v_token) > 4096
     or v_token ~ '[[:space:]]' then
    raise exception 'INVALID_PUSH_TOKEN';
  end if;

  if v_device_name is not null and char_length(v_device_name) > 100 then
    raise exception 'INVALID_DEVICE_NAME';
  end if;

  insert into public.push_tokens (user_id, platform, token, device_name)
  values (auth.uid(), 'android', v_token, v_device_name)
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        device_name = excluded.device_name,
        updated_at = now();
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text := btrim(p_token);
begin
  if auth.uid() is null then
    raise exception 'FORBIDDEN';
  end if;

  delete from public.push_tokens
  where token = v_token
    and user_id = auth.uid();
end;
$$;

revoke all on function public.register_push_token(text, text, text)
  from public, anon;
revoke all on function public.unregister_push_token(text)
  from public, anon;
grant execute on function public.register_push_token(text, text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

comment on function public.register_push_token(text, text, text) is
  'Registers or reassigns the current device FCM token to the authenticated active user.';
comment on function public.unregister_push_token(text) is
  'Deletes the current user''s device FCM token during logout.';
