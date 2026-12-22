# 00. Foundations

**Goal:** make later changes safe to verify. No visible behaviour changes.

## Current state

- There are no tests.
- `npm run lint` reports 6 errors and 1 warning.
- `npm start` uses `next start`, which warns that it does not work with `output: "standalone"`.

## Steps

### 1. Tests
- Read `node_modules/next/dist/docs/app/guides/testing/vitest.md`.
- Install `vitest` as a dev dependency. Add `"test": "vitest run"`. Use the `node` environment and map `@/` to `src/`.
- Add `tests/helpers/db.ts`. For each test file it creates a temporary folder and sets `SPRING_CLUB_DATA_DIR` **before** importing any app module, then uses dynamic imports. `getLocalDb()` caches its handle on `globalThis.springLocalDb`, and `src/db/index.ts` opens the database on import, so clear that global and call `vi.resetModules()` between databases.
- Mock `next/headers`, because `mutations.ts` imports `lib/auth.ts`.
- Have the helper throw if the resolved data folder is the repo's `data/`.

### 2. First tests: record what already works
- `money.ts`: USD and LBP conversion, rounding, invalid input
- `createMember` with a plan creates one member, one subscription and one payment
- `completeSale` reduces stock and stores the right total; too little stock returns an error
- `renewSubscription` extends from the current end date when it is still in the future
- `applyChanges`: a newer row wins, an older row is ignored, another gym's row is rejected
- `migrateSqlite` runs twice without error

Do not lock in known bugs. Plan 03 lists them and adds their tests.

### 3. Lint
- `electron/main.cjs`: allow `require()` for `**/*.cjs` in `eslint.config.mjs`.
- `currency-switcher.tsx`: remove the `useEffect` that copies the prop into state. Give the rate form `key={usdToLbpRate}` and use an uncontrolled `defaultValue`.
- `pos-client.tsx`: remove the unused `_` in `dec()` by copying the cart and deleting the key.

### 4. Production start
- Add a script that copies `.next/static` and `public` into `.next/standalone`, then runs `server.js` with `HOSTNAME=127.0.0.1` and `PORT=43127`. `scripts/prepare-standalone.mjs` already does the copy; share the code.
- Set `SPRING_CLUB_DATA_DIR` explicitly. `getDataDir()` uses the working directory, so a changed start folder would silently open an empty database.
- Let the environment override host and port for hosted deployments.

### 5. Benchmark
Add `scripts/bench.mjs` (`npm run bench`):
- Create a temporary data folder and generate 2,000 members, 6,000 subscriptions, 6,000 payments, 8,000 sales and 8,000 sale items.
- Start the production server on a free port, sign in, and request each page 6 times.
- Print the first and median time and the HTML size, then stop the server it started and remove its temporary folder.
- Set `SPRING_CLUB_DESKTOP=1`, otherwise production cookies are `Secure` and do not work over HTTP.

## Done when
- [ ] `npm test`, `npm run lint`, `npx tsc --noEmit` and `npm run build` all pass
- [ ] `npm run bench` finishes in about a minute and prints a table
- [ ] `data/gym.sqlite` is unchanged by tests and the benchmark (compare a checksum)
- [ ] `npm start` opens the same data as `npm run dev`
