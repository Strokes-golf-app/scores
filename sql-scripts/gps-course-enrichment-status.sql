-- Automatic GPS enrichment queue.
-- Apply after sql-scripts/opengolfapi-course-maps.sql and before deploying
-- the retry worker. Inserts and name/location edits from any client or
-- import path are queued automatically (including direct SQL/bulk imports).

create table if not exists public.course_gps_enrichment (
  course_id uuid primary key references public.courses(id) on delete cascade,
  status text not null check (status in (
    'pending', 'linked', 'no_match', 'ambiguous', 'retryable_failure', 'partial'
  )),
  external_id text,
  attempt_count int not null default 0,
  last_attempt_at timestamptz,
  next_retry_at timestamptz,
  last_error_code text,
  candidate_evidence jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_course_gps_enrichment_status_retry
  on public.course_gps_enrichment(status, next_retry_at);

alter table public.course_gps_enrichment enable row level security;

drop policy if exists "authenticated users can read gps enrichment status" on public.course_gps_enrichment;
create policy "authenticated users can read gps enrichment status"
  on public.course_gps_enrichment
  for select using (auth.role() = 'authenticated');

create or replace function public.queue_course_gps_enrichment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    update public.golf_courses
       set linked_course_id = null
     where linked_course_id = new.id;
  end if;

  insert into public.course_gps_enrichment (
    course_id, status, attempt_count, next_retry_at, last_error_code,
    candidate_evidence, updated_at
  )
  values (
    new.id, 'pending', 0, now(), null, '[]'::jsonb, now()
  )
  on conflict (course_id) do update
    set status = 'pending',
        attempt_count = 0,
        next_retry_at = now(),
        last_error_code = null,
        candidate_evidence = '[]'::jsonb,
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists courses_queue_gps_enrichment_insert on public.courses;
create trigger courses_queue_gps_enrichment_insert
after insert on public.courses
for each row
execute function public.queue_course_gps_enrichment();

drop trigger if exists courses_queue_gps_enrichment_update on public.courses;
create trigger courses_queue_gps_enrichment_update
after update of name, location on public.courses
for each row
when (old.name is distinct from new.name or old.location is distinct from new.location)
execute function public.queue_course_gps_enrichment();

-- Queue the existing library once as part of the migration. Existing status
-- rows are preserved so this migration is safe to re-run.
insert into public.course_gps_enrichment (
  course_id, status, attempt_count, next_retry_at, candidate_evidence, updated_at
)
select id, 'pending', 0, now(), '[]'::jsonb, now()
from public.courses
on conflict (course_id) do nothing;
