# Decimal handicaps

Handicaps use one decimal place throughout the app. User-entered values pass
through `parseHandicap()`, which rounds to one decimal place and clamps values
to `0–54`. The `players.handicap` database column is `numeric(4,1)`. Net
scoring and stroke allocation use the preserved decimal value rather than
rounding the handicap to an integer.

When changing the schema or handicap parsing, keep the UI, RPC arguments,
database type, and scoring path consistent. The scoring implementation is in
`assets/golf.js`; shared input parsing is in `assets/core.js`. Run the focused
scoring suite with:

```sh
npx vitest run tests/golf.test.js
```
