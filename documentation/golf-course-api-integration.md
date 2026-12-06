# Course search and import

Strokes Golf has two distinct course-data features, both called through
Supabase Edge Functions rather than directly from browser code.

## Scorecard courses

The round setup and course-library screens search the shared `courses` table
first. When needed, `search-golf-course` searches GolfCourseAPI and
`get-golf-course` fetches course details. Imported results are cached in the
shared `courses` table, so subsequent searches can reuse them. The browser
does not receive the provider API key.

Configure `GOLF_COURSE_API_KEY` as a Supabase Edge Function secret. The
functions authenticate requests, validate inputs, enforce the app-wide daily
quota, and report provider errors safely. If the external search is limited
or unavailable, locally saved courses remain available.

## GPS courses and map features

The GPS screen uses `search-course` and `import-course` to search OpenGolfAPI
and fetch course geometry. Users may search by name or choose nearby search;
nearby search sends the device coordinates through the Edge Function to
OpenGolfAPI. Imported GPS courses and features are stored in the shared
Supabase course tables and cached on the device for offline yardages and a
schematic map. Live yardage calculations use device location locally.

GPS course enrichment can link a saved scorecard course to OpenGolfAPI data.
See [GPS course enrichment deployment](./gps-course-enrichment-deployment.md)
for the database setup, Edge Functions, retry worker, and required secrets.
Apple MapKit JS provides online satellite imagery when its token function and
credentials are configured; without them, the app uses its schematic map.

## Deployment references

- Edge Function source: `edge-functions/search-golf-course/`,
  `edge-functions/get-golf-course/`, `edge-functions/search-course/`, and
  `edge-functions/import-course/`.
- Database schema and quotas: `supabase_schema.sql` plus the GPS-specific
  scripts documented in `documentation/SETUP.md`.
- Provider secrets and Edge Function deployment: [development and deployment
  setup](./SETUP.md).

Do not put provider keys, Supabase service-role credentials, or MapKit signing
keys in browser files or the repository. Validate migrations and provider
configuration against staging before production deployment.
