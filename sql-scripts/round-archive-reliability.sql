-- Migration: make round archival guarded and idempotent
-- Run in the Supabase SQL Editor or through the project's migration process.
-- Safe to re-run.

begin;

-- Preserve the newest snapshot if older duplicate archives already exist.
with ranked_duplicates as (
  select ctid,
         row_number() over (
           partition by original_round_id
           order by ended_at desc, id desc
         ) as duplicate_number
  from public.completed_rounds
)
delete from public.completed_rounds cr
using ranked_duplicates rd
where cr.ctid = rd.ctid
  and rd.duplicate_number > 1;

create unique index if not exists completed_rounds_original_round_id_key
  on public.completed_rounds(original_round_id);

create or replace function public.end_round(p_round_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $$
declare
  v_host_user_id uuid;
  v_hole_count int;
  v_missing int;
  v_archived_host_user_id uuid;
  v_archived_status text;
begin
  select host_user_id, status
    into v_archived_host_user_id, v_archived_status
    from completed_rounds
    where original_round_id = p_round_id;
  if found then
    if v_archived_host_user_id is distinct from auth.uid()
        or v_archived_status is distinct from 'completed' then
      raise exception 'Round not found';
    end if;
    return;
  end if;

  select host_user_id, hole_count into v_host_user_id, v_hole_count
  from rounds where id = p_round_id;

  if v_host_user_id is null then
    raise exception 'Round not found';
  end if;
  if v_host_user_id is distinct from auth.uid() then
    raise exception 'Only the host can end this round';
  end if;

  select count(*) into v_missing
  from players p
  cross join generate_series(1, v_hole_count) as h
  where p.round_id = p_round_id
    and not exists (select 1 from scores s where s.player_id = p.id and s.hole = h);

  if v_missing > 0 then
    raise exception 'Not all scores have been entered yet';
  end if;

  update rounds set ended = true where id = p_round_id;
  perform public.archive_round(p_round_id);
end;
$$;

create or replace function public.archive_round(p_round_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $$
declare
  v_round rounds;
  v_all_user_ids uuid[];
  v_real_user_ids uuid[];
  v_archived_host_user_id uuid;
  v_archived_status text;
begin
  select * into v_round from rounds where id = p_round_id;
  if v_round is null then
    select host_user_id, status
      into v_archived_host_user_id, v_archived_status
      from completed_rounds
      where original_round_id = p_round_id;
    if found then
      if v_archived_host_user_id is distinct from auth.uid()
          or v_archived_status is distinct from 'completed' then
        raise exception 'Round not found';
      end if;
      return;
    end if;
    raise exception 'Round not found';
  end if;
  if v_round.host_user_id is distinct from auth.uid() then
    raise exception 'Only the host can archive this round';
  end if;
  if v_round.ended is not true or v_round.cancelled is true then
    raise exception 'Only ended rounds can be archived';
  end if;

  select coalesce(array_agg(distinct user_id), '{}') into v_all_user_ids
    from players where round_id = p_round_id and user_id is not null;
  select coalesce(array_agg(id), '{}') into v_real_user_ids
    from auth.users where id = any(v_all_user_ids) and is_anonymous is not true;

  insert into completed_rounds (
    original_round_id, code, course_name, host_user_id, participant_user_ids,
    round_snapshot, players_snapshot, scores_snapshot
  )
  select
    v_round.id, v_round.code, v_round.course_name, v_round.host_user_id, v_real_user_ids,
    to_jsonb(v_round),
    coalesce((select jsonb_agg(to_jsonb(p)) from players p where p.round_id = p_round_id), '[]'::jsonb),
    coalesce((select jsonb_agg(to_jsonb(s)) from scores s
              join players p on p.id = s.player_id where p.round_id = p_round_id), '[]'::jsonb)
  on conflict (original_round_id) do nothing;

  delete from rounds where id = p_round_id;
end;
$$;

commit;
