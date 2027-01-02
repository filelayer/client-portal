# Client portal

An open-source client portal: each client is an organization with its own private documents, share links that expire and can be revoked, and a record of access that keeps refused attempts too. Built with Next.js, Better Auth, Drizzle, PostgreSQL and [Filelayer](https://github.com/filelayer/filelayer).

It is meant for a firm or agency that shares documents with its clients. The firm's staff are owners or admins in their clients' organizations, and the client's contacts are members.

Files are handled by Filelayer, an open-source TypeScript library for your users' files. It is an alpha (`filelayer@1.0.0-alpha.6`): read its [LIMITATIONS.md](https://github.com/filelayer/filelayer/blob/a1-core/packages/a1/LIMITATIONS.md) before you depend on it.

## What it does

- Sign up and sign in with email and password, create an organization, and switch between the organizations you belong to.
- Invite someone to an organization as a member or an admin. Owners and admins may invite; a member may not, and an admin may not make anyone an owner, by invitation or by a role change (Better Auth's rules, checked in `scripts/e2e.mjs`). This version sends no email: the person who invites gets the link on screen, and it is never written to the server log. The organization's owners and admins see its pending invitations on the members page, and with them the links, since an invitation's id makes its link; a member sees none (checked in `scripts/e2e.mjs`).
- Upload, list, download, move to trash and restore the documents of the active organization. A document is visible to the whole organization, or only to the person who uploaded it.
- Share a document through a link that lasts 1 hour, 1 day or 7 days, and revoke it at any time. A revoked link answers 404.
- A record of access for owners and admins: who opened what and when, through the app or through a link, allowed or refused.

What a member of one organization gets for a document of another is a 404, the same answer as for a document that does not exist.

Who is asking always comes from the Better Auth session, in `lib/filelayer.ts`: the signed-in user, their active organization, and their role there, read from the `member` table on every request. A removal or a role change counts from the next request. Never from the URL, the body or a header.

## Run it

You need Node 22.18 or later (what `filelayer` asks for) and a PostgreSQL database.

```sh
npm install
cp .env.example .env.local   # then fill it in
npm run migrate
npm run dev
```

`npm run migrate` creates Better Auth's tables in the schema `public` (from `drizzle/`) and then Filelayer's in the schema `filelayer`. Run it again in your deploy step, before the app starts: the app never migrates on a request. On Vercel it migrates only the production deployment; a preview prints "not migrating" unless `MIGRATE_PREVIEW=1`, which you set only once previews have a database of their own. `drizzle.config.ts` keeps drizzle-kit to `public`, so it never touches Filelayer's tables, and `node scripts/drizzle-scope.mjs` checks it.

The environment:

- `DATABASE_URL`: your PostgreSQL.
- `BETTER_AUTH_SECRET`: a long random string that signs the session cookie.
- `BETTER_AUTH_URL` or `FILELAYER_PUBLIC_URL`: the address people reach the app at. On Vercel, the project's production domain is used when neither is set.
- Files: either `FILELAYER_API_KEY` for Filelayer Managed, which keeps the file records and the files, or an S3-compatible bucket (`S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`), with the file records in your PostgreSQL. With neither, in development only, files go to `.data/files` on this machine. A production start with neither stops with a message.
- `CRON_SECRET`: the cleanup route `/api/cron/filelayer-jobs` (files in the trash past their retention are purged, expired or abandoned uploads removed) runs only with `Authorization: Bearer <CRON_SECRET>`. `vercel.json` calls it once a day.

With your own bucket, uploads go from the browser straight to it, so the bucket needs a CORS rule for the app's address: AllowedOrigins the app's origin, AllowedMethods `PUT`, `GET` and `HEAD`, AllowedHeaders `content-type`, ExposeHeaders `etag`. `npx filelayer check` tests the bucket and prints that rule when it is missing.

## Check it

```sh
npm run typecheck && npm run lint && npm run build && node scripts/ci-smoke.mjs
```

Against a running app (`npm run dev` on port 3200, with `BETTER_AUTH_URL=http://localhost:3200`) and a PostgreSQL it may fill:

```sh
BASE=http://localhost:3200 node scripts/e2e.mjs        # what the portal promises, end to end
BASE=http://localhost:3200 node scripts/race.mjs 20    # two things at once, 20 rounds each
```

`scripts/race.mjs` needs a real PostgreSQL with several connections. It holds a lock on its own connection so that the requests of each case meet, checks that they all wait on it, and fails with "race not reached" otherwise. Its cases: two invitations for the same person accepted at the same time give one membership; a member removed while downloading gets 401 from the request after the removal; an admin demoted while reading the record of access is refused from the next request.

CI runs both on Node 22 and 26, against a PostgreSQL service, with files in a local folder.

## Known limits of this version

- Sign-up does not verify email addresses. So until an invitation is accepted, its link works like a key: whoever has it can create an account with the invited email, if none exists yet, and join the organization with the invited role. Send each link to its person only, never in a shared chat or an issue. `scripts/e2e.mjs` shows this as it is today; when email verification comes, `requireEmailVerificationOnInvitation` in `lib/auth.ts` turns on and that step turns around.
- Two invitations for the same person to the same organization, accepted at the same instant, give one membership, and the second request ends in an error 500 rather than a plain refusal.

## Not in this version

Outgoing email, a brand or domain per client, folders, search, previews, billing, SSO and client-side encryption.

License: MIT.
