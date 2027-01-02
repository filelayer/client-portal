# Changelog

This is the client portal: an open-source Next.js app where each client is an organization with its own private documents, share links that expire and can be revoked, and a record of access that keeps refused attempts too. Files are handled by Filelayer, an open-source TypeScript library for your users' files.

## 0.1.0 (unreleased)

The first version. Accounts and organizations with Better Auth (email and password, owner, admin and member, invitations by link, an active organization), its tables in PostgreSQL with Drizzle. Documents of the active organization with Filelayer: upload, list, download, trash and restore, visible to the organization or only to the uploader. Share links of 1 hour, 1 day or 7 days that can be revoked. A record of access for owners and admins. Files in Filelayer Managed, or in your PostgreSQL and an S3-compatible bucket.

A member's role is read from the `member` table on every request, so a removal or a role change counts from the next one. A role Better Auth stores as a list ("member,admin") counts as its strongest known role, and an unknown role gives no access. Someone who is already a member and accepts another invitation gets a plain refusal, and two invitations accepted at the same instant still give one membership, the second ending in an error 500: the table has a unique index on organization and user. Owners and admins invite; a member may not, and an admin may not make anyone an owner.

Known limit: sign-up does not verify email addresses, so an invitation link works like a key until it is accepted. Whoever has it can sign up with the invited email, if nobody has, and join. The link is shown on screen to the person who invites and never written to the server log; owners and admins see the pending invitations, and so their links; members see none.

`scripts/e2e.mjs` checks the promises end to end and `scripts/race.mjs` the races, both in CI on Node 22 and 26 against a PostgreSQL service.
