# 02. Security

**Goal:** make cloud mode safe for real member data. Do not host the app publicly before this is done.

## Problems

| # | Problem | How we know |
| --- | --- | --- |
| 1 | A desk user can make themselves owner by pushing a `users` row to `/api/cloud/sync` | Reproduced on a test copy |
| 2 | Sync responses include every user's password hash | Reproduced |
| 3 | The desk never calls `/api/cloud/login`. It checks its own local database, which contains the default owner, then signs a token with the secret it shares with the server. Anyone at a new desk PC could sign in as owner with the default password | Read in `verifyCloudUser` and `ensureDefaultOwner` |
| 4 | If `SPRING_CLUB_SESSION_SECRET` is unset, the secret comes from the admin password, which defaults to a public value | Read in `sessionSecret` |
| 5 | Passwords use a single fast SHA-256 | Read in `auth.ts` |
| 6 | The local session cookie **is** the stored password hash, so a leaked database gives a working login | Read in `createLocalSession` |
| 7 | Tokens stay valid for 14 days after a role change, password reset or user removal | Read in `readCloudSessionToken` |
| 8 | No limit on login attempts | Read |
| 9 | If `members` is empty, startup clears all business tables and loads demo data | Read in `ensureSeeded` and `seedDatabase` |

## Steps

### 1. Stop automatic demo data (do this first)
- Replace `ensureSeeded` with `ensureBaseRows`, which only inserts a settings row if missing. It never deletes. Call it once from the database setup path, not from each page.
- `scripts/seed.ts` must refuse to run when the database has any members or sales, unless `--force` is given. Print the database path either way.
- Existing demo rows in current databases stay as they are. Mention this to the user.

### 2. Permission rules in the sync API
Add `src/data/sync-policy.ts` and apply it on the **server** in `/api/cloud/sync`, before `applyChanges`:

| Entity | Desk | Owner |
| --- | --- | --- |
| members, subscriptions, payments, products, stock_moves, sales, sale_items | Upsert | Upsert |
| settings | `currency`, `usdToLbpRate` only | All except the fields below |
| plans, gyms | Reject | Upsert |
| users | Own row, password only | Upsert |
| any delete | Reject | Reject (the app never sends deletes) |

- Never accept or send `settings.adminPasswordHash` or `settings.mode`. They belong to one device. Filter them on push **and** pull, or one device can change another's mode.
- For a desk user's own row, keep the server's `role`, `email` and `gymId`.
- Validate each change with `zod` (installed but unused): known entity, known columns, correct types.
- Skip rejected changes and return them as `rejected: [{ entity, entityId, reason }]`. The desk removes them from its outbox and records the reason. Failing the whole request would block that desk's sync permanently.

### 3. Keep password hashes on the server
- Remove `passwordHash` from everything `collectChangesSince` returns over HTTP. When applying a pulled user, keep the existing local hash.
- `users.password_hash` is `NOT NULL`, so insert an unusable value for users who have never signed in on that desk. It must never verify.

### 4. Real cloud login from the desk
- When `SPRING_CLUB_CLOUD_URL` is set, sign in through `/api/cloud/login`. Wrong password means failure, with no local fallback.
- Fall back to the local hash only when the server cannot be reached, and only for a user who has signed in on this desk before.
- Store the server's token in its own httpOnly cookie and send it as the Bearer token. The desk's own session cookie uses the desk's own secret, so the desk no longer needs the server's secret.
- After an offline login there may be no valid server token. Keep working locally and show "Sign in again to sync". Treat a 401 the same way, and keep the outbox.
- Never create the default owner on a desk that has a cloud URL.
- Update both env example files and the README, which currently tell users to share the secret.

### 5. Passwords
- Use `scrypt` from `node:crypto` (async) with a random 16-byte salt. Store `scrypt$N$r$p$salt$hash`, with N=32768, r=8, p=1 and a `maxmem` that allows it.
- Accept old hashes once: after a successful login with one, save the new format.
- `verifyPassword`, `verifyCloudUser`, `changeCloudPassword`, `changeLocalPassword`, `createDeskUser`, `setDeskUserPassword` and `seed.ts` all use the old functions.
- Minimum length 8 for new passwords. Do not lock out existing shorter ones.

### 6. Sessions
- Secret: use the environment variable, otherwise generate 32 random bytes into `session-secret` in the data folder with mode 0600. When hosted, refuse to start without the variable.
- Replace the local cookie with a signed token that expires.
- Add `session_version` to `users` and `settings`. Put it in the token and increase it on a password change, reset or role change.
- On every authenticated request, load the user from the database, and use the **database** role, not the token's. Include the sync API. Wrap it in React `cache()` so it runs once per request.
- Everyone is signed out once by this release. Mention it to the user.

### 7. First run
- Remove the default password from the login page text and placeholders.
- Local: if no password is stored and `FORGE_ADMIN_PASSWORD` is unset, show `/setup` to choose one. This also covers existing installs still on the default.
- Hosted: create the first owner from `SPRING_CLUB_OWNER_EMAIL` and `SPRING_CLUB_OWNER_PASSWORD` only when there are no users.

### 8. Smaller fixes
- Login limit: 5 failures per account and address in 15 minutes, then wait. In memory is enough for one server. Return the same message for unknown emails and wrong passwords.
- `electron/main.cjs`: only pass `https:` links to `shell.openExternal`.

## Done when
- [ ] Tests: a desk token cannot change a role, a plan, another user or the gym; a rejected change does not block later ones
- [ ] Tests: no HTTP response contains `passwordHash` or `adminPasswordHash`
- [ ] Tests: old hashes still sign in and are upgraded; a password change ends existing sessions
- [ ] Tests: an empty members table with products present loses nothing at startup
- [ ] Manual, with a hosted server and a desk on separate data folders: login, wrong password, offline login, expired token, reconnect
- [ ] `/security-review` run on the branch, with its findings handled
