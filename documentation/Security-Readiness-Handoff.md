# Strokes Golf security and release notes

This document describes the current repository implementation. It does not
confirm which SQL migrations, Edge Functions, provider secrets, or security
settings are deployed in a particular Supabase project; verify those against
the production project before release.

## Architecture

- The static web and Capacitor iOS clients use the public Supabase
  publishable/anon key. Database row-level security and protected RPCs provide
  access control.
- Round codes are invite credentials. Pre-join lookups return limited
  information; full round state is intended for members after joining.
- Scores, memberships, host operations, friend data, completed history, and
  deletion have server-side database/RPC checks in `supabase_schema.sql` and
  the relevant SQL scripts.
- External course services are accessed through Supabase Edge Functions.
  Functions validate requests and use server-side credentials; service-role
  credentials must not be copied into browser code or iOS resources.
- The app stores a limited session/resume state and offline GPS course data
  locally. GPS yardage calculations use device location; nearby-course search
  sends coordinates to the GPS course-search function and OpenGolfAPI.

## Important deployment checks

1. Compare production schema and policies with the repository SQL. Apply
   feature migrations deliberately and back up data first.
2. Verify each deployed Edge Function version and secret configuration,
   including API keys, MapKit signing credentials, and the GPS retry worker
   secret.
3. Use disposable accounts in staging to test invitation joins, membership
   checks, score editing, completed-round visibility, friend history, and
   account deletion.
4. Confirm service-role keys and provider credentials are absent from client
   files, Vercel static assets, and the iOS bundle.
5. Complete the privacy review and iOS checks in
   [App Store release guidance](./app-store-release.md).

For code-specific guidance see
[authorization protections](./vulnerability-fix.md),
[account deletion](./account-deletion.md), and
[development and deployment setup](./SETUP.md).
