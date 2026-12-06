# Automatic GPS course enrichment deployment

This feature enriches saved scorecard courses with OpenGolfAPI map data.

## Deploy the database migration

Run `sql-scripts/gps-course-enrichment-status.sql` in the Supabase SQL Editor
after `sql-scripts/opengolfapi-course-maps.sql`.

The migration:
- Creates/updates the enrichment status queue.
- Queues all newly inserted courses, including direct SQL and bulk imports.
- Re-queues a course when its name or location changes, clearing its old GPS
  link so the changed identity can be matched again.

## Deploy Edge Functions

In the Supabase Dashboard, open **Edge Functions** and deploy each function
from its matching source file in the repository:

- `search-course` — `edge-functions/search-course/search-course.ts`
- `import-course` — `edge-functions/import-course/import-course.ts`
- `enrich-gps-course` — `edge-functions/enrich-gps-course/enrich-gps-course.ts`
- `process-gps-enrichment-retries` —
  `edge-functions/process-gps-enrichment-retries/process-gps-enrichment-retries.ts`

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and
`SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not put the service-role
key in browser code. The retry worker requires a separate
`GPS_ENRICHMENT_WORKER_SECRET` Edge Function secret and checks it in the
`x-gps-worker-secret` request header. The search/import functions accept the
service-role token only for internal server-to-server calls; ordinary user
requests continue to be checked through Supabase Auth.

## Enable automatic retries

The GitHub Actions workflow
`.github/workflows/retry-gps-enrichment.yml` runs every 15 minutes and can also
be started manually. Configure these repository Actions secrets, using the
same randomly generated worker secret in Supabase Edge Function secrets and
GitHub Actions. The service-role key is also sent as the bearer token for
Supabase Edge Function gateway authentication; the separate worker secret is
checked by the function itself.

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GPS_ENRICHMENT_WORKER_SECRET`

Scheduled GitHub Actions workflows run from the repository's default branch,
so the workflow starts running on its schedule after this branch is merged
into the default branch. A repository administrator may alternatively
configure an equivalent Supabase scheduled invocation of
`process-gps-enrichment-retries`.

The worker processes up to 25 due queue rows per run. Transient/partial
failures are retried with exponential backoff, up to six attempts. Terminal
`no_match` and `ambiguous` outcomes are not automatically retried.

## Existing courses

The migration queues existing courses that do not already have an enrichment
status row. The scheduled worker will process them. Existing status rows are
preserved, so re-running the migration does not reset prior outcomes.
