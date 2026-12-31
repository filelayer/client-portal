// End to end, against a running app and a database of its own that this run may fill:
//   BASE=http://localhost:3200 CRON_SECRET=... node scripts/e2e.mjs
// Three people sign up; A and B each create an organization for a client; A invites C. Then it checks
// what the portal promises: one organization never reaches another's documents (404, as for a file that
// does not exist), links expire and can be revoked, the record of access holds refused attempts too, and
// someone removed from an organization loses access from their next request.
// Every name it creates carries a random tag, so it can run again on the same database.
import { AsyncLocalStorage } from "node:async_hooks";
import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { createClient } from "filelayer/client";

const BASE = process.env.BASE ?? "http://localhost:3200";
const tag = Math.random().toString(36).slice(2, 8);
const step = (line) => console.log(`e2e: ${line}`);

// Each person has a cookie jar; every request to the app made inside as(person, ...) carries it,
// with the app's origin, as a browser on the page would.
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
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error(`${path}: ${r.status} ${text.slice(0, 200)}`);
    return data;
  });
}

function person(name) {
  return { name, email: `${name.toLowerCase()}-${tag}@example.com`, cookies: new Map(), fl: createClient({ baseUrl: `${BASE}/api/filelayer` }) };
}
const files = (p) => p.fl.files;
const call = (p, fn) => as(p, () => fn(files(p)));
const code = async (promise) => {
  try {
    await promise;
    return "ok";
  } catch (e) {
    return e.code ?? e.status ?? e.message;
  }
};
const status = (p, path, init) => as(p, async () => {
  const r = await fetch(`${BASE}${path}`, init);
  await r.body?.cancel();
  return r.status;
});

const A = person("Ana");
const B = person("Ben");
const C = person("Cai");
for (const p of [A, B, C]) await api(p, "/sign-up/email", { name: p.name, email: p.email, password: `pw-${tag}-${p.name}-long` });
step("three people signed up");

await api(A, "/organization/create", { name: `Client X ${tag}`, slug: `x-${tag}` });
await api(B, "/organization/create", { name: `Client Y ${tag}`, slug: `y-${tag}` });
step("A owns X, B owns Y");

const blob = (text) => new Blob([text], { type: "text/plain" });
const fx = await call(A, (f) => f.upload(blob(`x document ${tag}`), { name: `x-${tag}.txt`, access: "workspace" }));
const fxPrivate = await call(A, (f) => f.upload(blob(`x private ${tag}`), { name: `x-private-${tag}.txt`, access: "private" }));
const fy = await call(B, (f) => f.upload(blob(`y document ${tag}`), { name: `y-${tag}.txt`, access: "workspace" }));
step("one document in Y, two in X (one of them private)");

// One organization never reaches another's: the same 404 as an id that does not exist.
strictEqual(await code(call(B, (f) => f.get(fx.id))), "not_found", "B reads X's document");
strictEqual(await code(call(B, (f) => f.downloadUrl(fx.id))), "not_found", "B downloads X's document");
strictEqual(await code(call(B, (f) => f.delete(fx.id))), "not_found", "B trashes X's document");
strictEqual(await code(call(B, (f) => f.share(fx.id, { expiresIn: "1h" }))), "not_found", "B shares X's document");
strictEqual(await code(call(A, (f) => f.get(fy.id))), "not_found", "A reads Y's document");
const missing = fx.id.slice(0, -4) + (fx.id.endsWith("zzzz") ? "yyyy" : "zzzz");
strictEqual(await code(call(B, (f) => f.get(missing))), await code(call(B, (f) => f.get(fx.id))), "same answer as a well-formed id that does not exist");
ok(!(await call(B, (f) => f.list())).files.some((f) => f.id === fx.id), "X's document is not in B's list");
step("Y does not reach X, X does not reach Y: 404 not_found");

// An invitation: only the person it was sent to may accept it, once.
const invite = await api(A, "/organization/invite-member", { email: C.email, role: "member" });
const wrong = await code(api(B, "/organization/accept-invitation", { invitationId: invite.id }));
ok(/403/.test(String(wrong)), `someone else accepts C's invitation: ${wrong}`);
await api(C, "/organization/accept-invitation", { invitationId: invite.id });
const again = await code(api(C, "/organization/accept-invitation", { invitationId: invite.id }));
ok(/400/.test(String(again)), `the same invitation twice: ${again}`);
step("C accepted A's invitation; B could not, and C could not twice");

// Who may invite, and with what role. A member may not invite; an admin may invite members and admins,
// but may not make anyone an owner, by invitation or by a role change.
const D = person("Dee");
await api(D, "/sign-up/email", { name: D.name, email: D.email, password: `pw-${tag}-${D.name}-long` });
const asAdmin = await api(A, "/organization/invite-member", { email: D.email, role: "admin" });
await api(D, "/organization/accept-invitation", { invitationId: asAdmin.id });
const byAdmin = await api(D, "/organization/invite-member", { email: `by-admin-${tag}@example.com`, role: "member" });
ok(byAdmin.id, "an admin invites a member");
const byMember = await code(api(C, "/organization/invite-member", { email: `someone-${tag}@example.com`, role: "member" }));
ok(/403/.test(String(byMember)), `a member invites: ${byMember}`);
const ownerByAdmin = await code(api(D, "/organization/invite-member", { email: `owner-${tag}@example.com`, role: "owner" }));
ok(/403/.test(String(ownerByAdmin)), `an admin invites an owner: ${ownerByAdmin}`);
const fullX = await api(A, "/organization/get-full-organization");
const cRow = fullX.members.find((m) => m.user.email === C.email);
const promote = await code(api(D, "/organization/update-member-role", { memberId: cRow.id, role: "owner" }));
ok(/403/.test(String(promote)), `an admin makes a member an owner: ${promote}`);
const selfPromote = await code(api(D, "/organization/update-member-role", { memberId: fullX.members.find((m) => m.user.email === D.email).id, role: "owner" }));
ok(/403/.test(String(selfPromote)), `an admin makes themself an owner: ${selfPromote}`);
ok(/,?admin,?/.test((await api(A, "/organization/get-full-organization")).members.find((m) => m.user.email === D.email).role), "D is still an admin");
step("a member may not invite; an admin may not make anyone an owner, by invitation or role change");

// KNOWN LIMIT of this version, not a protection: sign-up does not verify email addresses, so whoever holds
// an invitation link can sign up with the invited email, if nobody has, and join. When email verification
// comes, this step turns around: the acceptance must then be refused.
const invited = `invited-${tag}@example.com`;
const keyLink = await api(A, "/organization/invite-member", { email: invited, role: "member" });
// The pending invitation's id is the key: only owners and admins see it (Better Auth gives pending
// invitations only to those who may create them). A member gets none, by either route.
const seenByMember = (await api(C, "/organization/get-full-organization")).invitations ?? [];
ok(!seenByMember.some((i) => i.id === keyLink.id), "a member sees the pending invitation in the organization");
const listedForMember = await code(api(C, "/organization/list-invitations"));
ok(/403/.test(String(listedForMember)), `a member lists the pending invitations: ${listedForMember}`);
ok((await api(D, "/organization/get-full-organization")).invitations.some((i) => i.id === keyLink.id), "an admin sees it");
const holder = { name: "Holder", email: invited, cookies: new Map(), fl: createClient({ baseUrl: `${BASE}/api/filelayer` }) };
await api(holder, "/sign-up/email", { name: "Holder", email: invited, password: `pw-${tag}-holder-long` });
strictEqual(await code(api(holder, "/organization/accept-invitation", { invitationId: keyLink.id })), "ok", "known limit: the link holder joins");
step("KNOWN LIMIT: whoever holds an invitation link can sign up with that email and join (no email verification in v0.1)");

ok((await call(C, (f) => f.list())).files.some((f) => f.id === fx.id), "C sees X's document");
strictEqual(await code(call(C, (f) => f.get(fxPrivate.id))), "not_found", "C reads A's private document");
strictEqual(await code(call(C, (f) => f.delete(fx.id))), "forbidden", "a member trashes someone else's document");
step("C, a member of X, sees X's document, not A's private one, and may not trash A's");

// Links: expire, can be revoked, and are opened by anyone holding them.
const link = await call(A, (f) => f.share(fx.id, { expiresIn: "1h" }));
ok(link.url && new Date(link.expiresAt).getTime() - Date.now() <= 3600_000 + 5_000, "the link lasts one hour");
const linkPath = new URL(link.url).pathname;
const anon = { name: "anon", cookies: new Map() };
const opened = await as(anon, () => fetch(`${BASE}${linkPath}`, { redirect: "manual" }));
await opened.body?.cancel();
ok([200, 302, 303, 307].includes(opened.status), `someone with the link opens it: ${opened.status}`);
await call(A, (f) => f.unshare(link.id));
strictEqual(await status(anon, linkPath, { redirect: "manual" }), 404, "a revoked link");
step("a one-hour link opened without signing in, then revoked: 404");

// The record of access, for owners and admins: B's attempt on X's document is there, refused, external.
const trail = (await as(A, () => A.fl.audit.list({ limit: 200 }))).events;
ok(trail.some((e) => e.decision === "deny" && e.external), "X's record holds B's refused attempt, as external");
ok(trail.some((e) => e.action === "link.download" && e.decision === "deny" && e.reason === "link_revoked"), "and the revoked link's refusal");
strictEqual(await code(as(C, () => C.fl.audit.list({ limit: 1 }))), "forbidden", "a member reads the record");
step("A's record of access has B's refused attempt and the revoked link; C may not read it");

// Removing someone: their next request is refused. C's active organization is still X: 401, no actor.
const full = await api(A, "/organization/get-full-organization");
const cMember = full.members.find((m) => m.user.email === C.email);
// While C downloads, A removes C; whatever was already past the check may finish, nothing errors.
const during = await Promise.all([
  ...Array.from({ length: 6 }, () => code(call(C, (f) => f.downloadUrl(fx.id)))),
  api(A, "/organization/remove-member", { memberIdOrEmail: cMember.id }).then(() => "removed"),
]);
ok(during.every((r) => ["ok", "removed", 401, "unauthenticated", "not_found"].includes(r)), `during the removal: ${JSON.stringify(during)}`);
for (let i = 0; i < 3; i++) {
  const after = await code(call(C, (f) => f.downloadUrl(fx.id)));
  ok(after === 401 || after === "unauthenticated", `C after the removal: ${after}`);
}
strictEqual(await status(C, "/api/filelayer/files"), 401, "C lists files after the removal");
step(`C removed while downloading (${during.filter((r) => r === "ok").length} of 6 got through first); every request after it: 401`);

// C switches to an organization of their own: X's document is a 404 there.
await api(C, "/organization/create", { name: `Client Z ${tag}`, slug: `z-${tag}` });
strictEqual(await code(call(C, (f) => f.get(fx.id))), "not_found", "C, now in Z, reads X's document");
step("C, now in an organization of their own, gets 404 for X's document");

// Trash and back.
await call(A, (f) => f.delete(fx.id));
ok((await call(A, (f) => f.list({ state: "trashed" }))).files.some((f) => f.id === fx.id), "in the trash");
await call(A, (f) => f.restore(fx.id));
ok((await call(A, (f) => f.list())).files.some((f) => f.id === fx.id), "restored");
step("trash and restore");

// The cleanup route: only with the secret.
strictEqual(await status(anon, "/api/cron/filelayer-jobs"), 401, "cron without the secret");
if (process.env.CRON_SECRET) {
  const r = await realFetch(`${BASE}/api/cron/filelayer-jobs`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  strictEqual(r.status, 200, "cron with the secret");
  deepStrictEqual(Object.keys(await r.json()).sort(), ["expired", "orphans", "purged"], "counts only");
  step("cleanup route: 401 without the secret, counts with it");
}
step("all ok");
