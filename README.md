# Strokes Golf

Strokes Golf is a live golf scorecard and round-sharing app for the web and
iOS. Players can enter scores on their own devices while the group follows
the round and leaderboards update in real time.

## Features

- Email/password, Google, and iOS Sign in with Apple authentication, plus
  anonymous guest sign-in when joining a round invitation.
- Create, invite players to, join, resume, edit, cancel, and complete rounds.
  Round hosts can manage round settings and enter scores for other players.
- 9- and 18-hole scorecards with pars, hole handicap indexes, scores, and
  putts; handicaps retain one decimal place.
- Gross, Net, Stableford, Skins, Match play, Side Match, Nassau, and Sixes
  formats, with optional stakes and calculated money summaries.
- Team tournaments with configurable teams, captains, match pairings, and
  Best Ball.
- Realtime leaderboards, completed-round history, and friend connections
  with friend-round views.
- A shared course library, manual course entry, and scorecard course search
  and import through Supabase Edge Functions.
- GPS course search, green and hazard yardages, satellite course maps when
  available, a schematic map fallback, Practice mode, and locally cached
  courses for offline use.
- Profile management, feedback by email, and in-app account deletion.

## Architecture

The app is plain HTML, CSS, and JavaScript. There is no bundler or browser
module system: scripts in [index.html](./index.html) load in dependency order
and share global state. [assets/golf.js](./assets/golf.js) contains pure
scoring and tournament calculations; UI and Supabase logic live in the
other feature files under [assets/](./assets).

Supabase provides authentication, Postgres storage, realtime subscriptions,
and Edge Functions. `supabase_schema.sql` defines the core database schema,
RPCs, and row-level access policies. Feature-specific SQL and Edge Function
deployment notes are in [documentation/](./documentation). The browser calls
Supabase Edge Functions for external course APIs; API credentials and service
role keys must remain server-side.

Vercel hosts the static web app. Capacitor packages the same static files for
iOS; [capacitor.config.json](./capacitor.config.json) points Capacitor to
`www/`. Run `npm run sync:ios` after changing web assets to copy them into the
iOS project before building in Xcode.

## Privacy and App Store release

The policy is published at
[`https://www.strokes-golf.app/privacy.html`](https://www.strokes-golf.app/privacy.html)
and is also bundled as `privacy.html` in the iOS app. It is linked on the
sign-in and profile screens and in About & Credits. Review
[App Store release guidance](./documentation/app-store-release.md) before
submission; the live policy URL and App Store privacy disclosures must be
checked against the production services and data practices.

## Local development and tests

1. Install Node.js (see the version used in `.github/workflows/test.yml`).
2. Run `npm install`.
3. Serve the repository over HTTP with `python3 -m http.server 8000`, then
   open `http://localhost:8000`. The app does not work fully from `file://`.
4. Configure the Supabase project and required Edge Functions as described in
   [documentation/SETUP.md](./documentation/SETUP.md).
5. Run `npm test` for the Vitest suite. GitHub Actions runs it on pushes and
   pull requests. There is no separate build or lint command.

For production database or provider changes, use the relevant instructions in
`documentation/` and validate against a staging Supabase project first.
