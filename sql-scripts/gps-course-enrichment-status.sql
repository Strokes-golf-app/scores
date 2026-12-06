-- Automatic GPS enrichment status for scoring courses.
-- Run once after the OpenGolfAPI tables are installed.

create table if not exists public.course_gps_enrichment (
  course_id uuid primary key references public.courses(id) on delete cascade,
  status text not null check (status in (
    'pending',
    'linked',
    'no_match',
    'ambiguous',
    'retryable_failure',
    'partial'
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
