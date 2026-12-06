# Automated tests

The repository uses Vitest. `npm test` runs the complete test suite, and
GitHub Actions runs it on pushes and pull requests. There is no separate build
or lint step.

Tests cover the pure scoring engine (`assets/golf.js`), GPS geometry and
course-cache helpers, and focused behavior in the course and Edge Function
code. Browser UI, native plugins, Supabase integration, and the live iOS
package are not comprehensively covered by the automated suite; test those
flows manually in a staging environment and on a signed device before
release.

Run one file or a named test with:

```sh
npx vitest run tests/golf.test.js
npx vitest run -t "gives one stroke to the hardest"
```
