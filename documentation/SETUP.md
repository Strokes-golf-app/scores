# Development and deployment setup

Strokes Golf is a static HTML/CSS/JavaScript app. Vercel serves the web
version; Capacitor packages the same files from `www/` for iOS. Supabase
provides authentication, Postgres, realtime updates, and Edge Functions.

## Prerequisites

- Node.js and npm
- A Supabase project with permission to configure its database and Edge
  Functions
- A Vercel account for web hosting
- Xcode and an Apple Developer account for signing and distributing the iOS
  app

## Local development

1. Clone the repository and run `npm install`.
2. Ensure `assets/supabase-config.js` points at the intended Supabase project.
   The current file is already configured for the production project; do not
   replace its public URL or publishable/anon key unless intentionally moving
   the app to a different project. Never put a Supabase service-role key in
   client code.
3. Serve the repository root over HTTP:

   ```sh
   python3 -m http.server 8000
   ```

4. Open `http://localhost:8000`. Browser auth redirects and service requests
   need HTTP; opening `index.html` directly from `file://` is not supported.
5. Run `npm test` for the Vitest suite. There is no separate build or lint
   command. GitHub Actions runs tests on pushes and pull requests.

## Supabase project

For a new project, apply `supabase_schema.sql` in the SQL Editor to create the
core tables, RPCs, row-level security policies, and realtime configuration.
For an existing project, do not casually rerun a full schema or drop data:
review the relevant SQL migration and take a backup first.

Feature-specific database changes include:

- `sql-scripts/opengolfapi-course-maps.sql` for GPS course/map tables and
  access policies.
- `sql-scripts/gps-course-enrichment-status.sql` after the course-map SQL for
  automatic GPS data enrichment and retry status.
- `sql-scripts/account-deletion.sql` for the account-deletion cleanup
  migration when it has not already been applied.

Deploy these Supabase Edge Functions from the matching files under
`edge-functions/`:

| Function | Purpose |
| --- | --- |
| `search-golf-course` | Search scorecard courses through GolfCourseAPI |
| `get-golf-course` | Fetch/import scorecard course details |
| `search-course` | Search GPS courses through OpenGolfAPI |
| `import-course` | Import GPS course geometry and details |
| `enrich-gps-course` | Match a saved scorecard course to GPS course data |
| `process-gps-enrichment-retries` | Process due GPS enrichment retries |
| `mapkit-token` | Mint short-lived tokens for Apple MapKit JS |
| `delete-account` | Delete a signed-in user's account and associated data |

Supabase provides its project URL and server-side keys to Edge Functions.
Configure `GOLF_COURSE_API_KEY` for the GolfCourseAPI functions. MapKit
satellite imagery additionally needs `MAPKIT_TEAM_ID`, `MAPKIT_KEY_ID`, and
`MAPKIT_PRIVATE_KEY`. OpenGolfAPI's read endpoints do not require an API key.
Keep all service-role keys, API keys, and signing keys in Supabase secrets or
GitHub Actions secrets, never in the app.

Configure the production web origin in the functions' allowed-origin settings
when required. The iOS WebView origin is `capacitor://localhost`. The exact
requirements and retry workflow are documented in
[GPS course enrichment deployment](./gps-course-enrichment-deployment.md).
The account-deletion rollout and staging checks are in
[account deletion](./account-deletion.md).

Enable the Google provider in Supabase and configure its OAuth credentials
for web and iOS. Native iOS Sign in with Apple is implemented, but requires
the Apple Developer capability and Supabase provider configuration; see
[Apple sign-in setup](./apple-sign-in-setup.md). Email sign-up, verification,
password reset, and guest sign-in are supported by the app.

## Web deployment

Connect the repository to Vercel and deploy it as a static site from the
repository root. No build command is needed. Publish the domain
`www.strokes-golf.app` (or the intended production domain) and verify that
both `index.html` and `privacy.html` are publicly accessible. The App Store
Privacy Policy URL is
[`https://www.strokes-golf.app/privacy.html`](https://www.strokes-golf.app/privacy.html).

## iOS build

After changing `index.html`, `privacy.html`, or files under `assets/` or
`fonts/`, run:

```sh
npm run sync:ios
```

This refreshes `www/` from the web sources and runs `npx cap copy ios` so the
iOS project receives the updated app, including its local copy of the privacy
policy. Then open `ios/App/App.xcodeproj` in Xcode, select the App target,
configure the signing team and capabilities, and build/test on a physical
iPhone. The iOS app requests location only when the user opens GPS features;
the permission explanation is in `ios/App/App/Info.plist`.

## Release checks

Use the [App Store release checklist](./app-store-release.md) before
submission. In particular, test auth providers, GPS permission denial and
grant, offline course use, round sharing, account deletion, and the privacy
policy both at its public URL and inside the signed iOS app.
