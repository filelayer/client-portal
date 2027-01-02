// Two things at once, against a running app and the PostgreSQL it uses (a real one, with a pool of
// several connections: in PGlite everything goes through one connection and these races cannot happen).
//   BASE=http://localhost:3200 DATABASE_URL=... node scripts/race.mjs [rounds]
//
// Each case holds a gate: a transaction on its own connection that locks the membership tables against
// writes (reads still go through). The writes of the case then wait on that lock, and the script checks in
// pg_locks that they are all waiting before it opens the gate. If they never all arrive, the case fails
// with "race not reached" rather than passing on a run where nothing overlapped.
//
// Cases:
// 1. Two invitations to the same organization, for the same person, accepted at the same time: one
//    membership, with the invited role. (The same invitation twice is already serialized by Better Auth,
//    which accepts it only while it is still pending; two invitations are not, and Better Auth does not
//    look for an existing membership before adding one. The unique index on member is what holds.)
// 2. A member removed while they download: what was already past the check may finish, and every request
//    after the removal is committed answers 401 (their active organization is still that one: no actor).
// 3. An admin demoted to member while they read the record of access: after the change is committed, the
//    next read is refused. The role is read on each request, never kept.
//
// RACE_SABOTAGE=unique drops the one-membership index for case 1 (and puts it back): case 1 must then fail.
import { AsyncLocalStorage } from "node:async_hooks";
import { ok, strictEqual } from "node:assert";
import pg from "pg";
import { createClient } from "filelayer/client";

const BASE = process.env.BASE ?? "http://localhost:3200";
const ROUNDS = Number(process.argv[2] ?? 20);
const tag = Math.random().toString(36).slice(2, 8);
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });

const current = new AsyncLocalStorage();
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const person = current.getStore();
  if (!person || !url.startsWith(BASE)) return realFetch(input, init);
  const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
  if (person.cookies.size) headers.set("cookie", [...person.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
  headers.set("origin", BASE);
  const response = await realFetch(input, { ...init, headers, redirect: init.redirect ?? "manual" });
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = pair.indexOf("=");
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    if (value === "" || /max-age=0/i.test(line)) person.cookies.delete(name);
    else person.cookies.set(name, value);
  }
  return response;
};
const as = (person, fn) => current.run(person, fn);

async function api(person, path, body) {
  return as(person, async () => {
    const r = await fetch(`${BASE}/api/auth${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw Object.assign(new Error(`${path}: ${r.status} ${text.slice(0, 200)}`), { status: r.status });
    return text ? JSON.parse(text) : null;
  });
}
const outcome = (promise) => promise.then(() => "ok", (e) => e.code ?? e.status ?? e.message);

function person(name) {
  return { name, email: `${name.toLowerCase()}-${tag}@example.com`, cookies: new Map(), fl: createClient({ baseUrl: `${BASE}/api/filelayer` }) };
}
async function signUp(p) {
  await api(p, "/sign-up/email", { name: p.name, email: p.email, password: `pw-${tag}-${p.name}-long` });
  const { rows } = await db.query(`select id from "user" where email = $1`, [p.email]);
  p.id = rows[0].id;
  return p;
}

// The gate. Returns open(): it waits until `expected` statements are waiting on the lock, then commits.
async function gate() {
  const client = await db.connect();
  await client.query("begin");
  await client.query("lock table member, invitation in share row exclusive mode");
  return async function open(expected, what) {
    try {
      const until = Date.now() + 10_000;
      for (;;) {
        const { rows } = await client.query(
          `select count(*)::int as n from pg_locks l join pg_class c on c.oid = l.relation
           where not l.granted and c.relname in ('member', 'invitation')`,
        );
        if (rows[0].n >= expected) break;
        if (Date.now() > until) throw new Error(`${what}: race not reached (${rows[0].n} of ${expected} waiting)`);
        await new Promise((r) => setTimeout(r, 20));
      }
    } finally {
      await client.query("commit");
      client.release();
    }
  };
}

const memberships = async (org, user) => (await db.query(`select role from member where organization_id = $1 and user_id = $2`, [org, user])).rows;

const A = await signUp(person("Ana"));
const org = await api(A, "/organization/create", { name: `Race ${tag}`, slug: `race-${tag}` });
const fx = await as(A, () => A.fl.files.upload(new Blob([`race ${tag}`], { type: "text/plain" }), { name: `race-${tag}.txt`, access: "workspace" }));
console.log(`race: ${ROUNDS} rounds per case, organization ${org.id}`);

// Case 1.
const sabotage = process.env.RACE_SABOTAGE === "unique";
if (sabotage) await db.query(`drop index member_organization_user_uidx`);
try {
  for (let round = 1; round <= ROUNDS; round++) {
    const C = await signUp(person(`Cai${round}`));
    const invite = await api(A, "/organization/invite-member", { email: C.email, role: "admin" });
    // A second pending invitation for the same person, as when one is sent again by another admin.
    const second = `${invite.id}b`;
    await db.query(
      `insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
       select $2, organization_id, email, role, status, expires_at, created_at, inviter_id from invitation where id = $1`,
      [invite.id, second],
    );
    const open = await gate();
    const both = [outcome(api(C, "/organization/accept-invitation", { invitationId: invite.id })), outcome(api(C, "/organization/accept-invitation", { invitationId: second }))];
    await open(2, `case 1 round ${round}`);
    const results = await Promise.all(both);
    const rows = await memberships(org.id, C.id);
    strictEqual(rows.length, 1, `case 1 round ${round}: memberships after two accepts at once (${JSON.stringify(results)})`);
    strictEqual(rows[0].role, "admin", `case 1 round ${round}: the invited role`);
    ok(results.filter((r) => r === "ok").length >= 1, `case 1 round ${round}: one accept succeeds (${JSON.stringify(results)})`);
    // Once a member, a third invitation is refused with a plain 400, before Better Auth tries to add a row.
    const third = `${invite.id}c`;
    await db.query(
      `insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
       select $2, organization_id, email, role, 'pending', expires_at, created_at, inviter_id from invitation where id = $1`,
      [invite.id, third],
    );
    strictEqual(await outcome(api(C, "/organization/accept-invitation", { invitationId: third })), 400, `case 1 round ${round}: an invitation for someone already a member`);
  }
} finally {
  if (sabotage) {
    // The sabotaged rounds may have left two memberships for one person: keep one, then put the index back.
    await db.query(`delete from member a using member b where a.organization_id = b.organization_id and a.user_id = b.user_id and a.id > b.id`);
    await db.query(`create unique index member_organization_user_uidx on member (organization_id, user_id)`);
  }
}
console.log(`race: case 1 ok, ${ROUNDS} rounds: two invitations accepted at once, one membership`);

// Cases 2 and 3 use one member, re-invited each round.
const M = await signUp(person("Mia"));
async function join(role) {
  const invite = await api(A, "/organization/invite-member", { email: M.email, role });
  await api(M, "/organization/accept-invitation", { invitationId: invite.id });
  const { rows } = await db.query(`select id from member where organization_id = $1 and user_id = $2`, [org.id, M.id]);
  return rows[0].id;
}

// Case 2.
let through = 0;
for (let round = 1; round <= ROUNDS; round++) {
  const memberId = await join("member");
  strictEqual(await outcome(as(M, () => M.fl.files.downloadUrl(fx.id))), "ok", `case 2 round ${round}: a member downloads`);
  const open = await gate();
  const removal = outcome(api(A, "/organization/remove-member", { memberIdOrEmail: memberId }));
  // The downloads run while the removal waits at the gate: they read the membership as it still is.
  const during = Array.from({ length: 4 }, () => outcome(as(M, () => M.fl.files.downloadUrl(fx.id))));
  const settled = await Promise.all(during);
  await open(1, `case 2 round ${round}`);
  strictEqual(await removal, "ok", `case 2 round ${round}: the removal`);
  through += settled.filter((r) => r === "ok").length;
  for (const r of settled) ok(["ok", 401, "unauthenticated"].includes(r), `case 2 round ${round}: during the removal ${r}`);
  for (let i = 0; i < 2; i++) {
    const after = await outcome(as(M, () => M.fl.files.downloadUrl(fx.id)));
    ok(after === 401 || after === "unauthenticated", `case 2 round ${round}: a download after the removal is committed: ${after}`);
  }
  strictEqual((await memberships(org.id, M.id)).length, 0, `case 2 round ${round}: no membership left`);
}
console.log(`race: case 2 ok, ${ROUNDS} rounds: ${through} downloads got through while the removal waited; every one after it, 401`);

// Case 3.
for (let round = 1; round <= ROUNDS; round++) {
  const memberId = await join("admin");
  strictEqual(await outcome(as(M, () => M.fl.audit.list({ limit: 1 }))), "ok", `case 3 round ${round}: an admin reads the record`);
  const open = await gate();
  const change = outcome(api(A, "/organization/update-member-role", { memberId, role: "member" }));
  const during = await outcome(as(M, () => M.fl.audit.list({ limit: 1 })));
  await open(1, `case 3 round ${round}`);
  strictEqual(await change, "ok", `case 3 round ${round}: the role change`);
  ok(during === "ok" || during === "forbidden", `case 3 round ${round}: during the change ${during}`);
  strictEqual(await outcome(as(M, () => M.fl.audit.list({ limit: 1 }))), "forbidden", `case 3 round ${round}: the record after the change is committed`);
  await db.query(`delete from member where id = $1`, [memberId]);
}
console.log(`race: case 3 ok, ${ROUNDS} rounds: a demoted admin is refused from the next request`);

await db.end();
console.log("race: all ok");
