# App Store release checklist

This checklist records the repository's current iOS packaging and privacy
setup. Completing it does not replace checking Apple's current App Review
requirements or validating the production Supabase configuration.

## Privacy policy

- Public Privacy Policy URL for App Store Connect:
  [`https://www.strokes-golf.app/privacy.html`](https://www.strokes-golf.app/privacy.html)
- The non-`www` domain redirects to the `www` domain. Use the final HTTPS URL
  above in App Store Connect.
- The policy is also bundled as `privacy.html` in the Capacitor app. In the
  app, it is linked from the sign-in screen, Manage Profile, and About &
  Credits.
- After editing `privacy.html` or the app shell, run `npm run sync:ios`, deploy
  the web files, then verify both the public URL and a signed iOS build. The
  app's local policy page must open without requiring a network connection.

## Disclosures to verify

Review the live production setup and complete App Store Connect's App Privacy
details based on the data actually collected and linked to users. Current
code and policy describe:

- Account identifiers, email addresses for email accounts, and sign-in
  provider data (Google and native iOS Sign in with Apple); guest accounts
  have an anonymous account identifier.
- Profile fields, friend relationships, and round participation, settings,
  scores, putts, and optional stakes.
- Device location used locally for GPS yardages. If a user chooses nearby
  course search, coordinates are sent through Supabase to OpenGolfAPI.
- Course searches and imports sent through Supabase Edge Functions to
  GolfCourseAPI or OpenGolfAPI; Apple MapKit is used for online satellite maps.
- Local storage for sign-in/session state and offline course/map data.
- No in-app advertising or analytics SDKs are present in the app code.

Check whether the production hosting, identity, database, map, and API
providers' current practices require any additional disclosures. Do not rely
only on this list when filling out the App Privacy questionnaire.

## Build and test

1. Confirm production Supabase schema, RLS policies, Edge Functions, provider
   credentials, and account deletion are deployed and have passed staging
   verification.
2. Confirm Apple sign-in is enabled for the production Supabase project and
   test it on a signed iOS build. Google sign-in and email sign-in should also
   be tested.
3. Run `npm test` and `npm run sync:ios`.
4. Open `ios/App/App.xcodeproj`, set the release signing team, verify the
   `com.strokesgolf.app` bundle identifier and required capabilities, and
   archive a release build.
5. On a physical device, test account creation/login, round invite/join,
   realtime score entry, round history, account deletion, and GPS with both
   location permission granted and denied. Verify GPS can be used in Practice
   mode without location permission.
6. Open Privacy Policy from the sign-in screen, Manage Profile, and About &
   Credits. Confirm it displays correctly offline and its links (including
   email contact) work as expected.
7. Check the hosted policy URL returns HTTPS successfully after the final web
   deployment. Ensure its date and disclosures match the submitted app.

The current policy contact is `strokesadmin@gmail.com`. Review the current
Apple guidelines for sign-in options, privacy, account deletion, and any
required privacy manifests or SDK declarations before submission.
