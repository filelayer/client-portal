// Checks with no network: how Better Auth roles become Filelayer roles, and who the cron route lets in.
// Imported by scripts/ci-smoke.mjs, so CI runs it on Node 22 and 26.
import { deepStrictEqual, strictEqual } from "node:assert";
import { toRole } from "../lib/roles.ts";
import { cronResponse } from "../lib/cron.ts";

for (const [value, want] of [
  ["owner", "owner"],
  ["admin", "admin"],
  ["member", "member"],
  // A comma-separated list: the strongest known role counts, wherever it is.
  ["member,admin", "admin"],
  ["admin, member", "admin"],
  ["member,owner,admin", "owner"],
  // Unknown roles give nothing; with no known one, no access.
  ["billing", null],
  ["billing,member", "member"],
  ["", null],
  [null, null],
  [undefined, null],
  // Names are exact: no case folding, no prototype keys.
  ["Admin", null],
  ["constructor", null],
  ["__proto__", null],
]) {
  strictEqual(toRole(value), want, `toRole(${JSON.stringify(value)})`);
}
console.log("smoke: roles ok");

const calls = [];
const jobs = async () => (calls.push("jobs"), { purged: 0, expired: 0, orphans: 0 });
const req = (auth) => new Request("http://x/api/cron/filelayer-jobs", auth === undefined ? {} : { headers: { authorization: auth } });
for (const [what, env, auth, status, ran] of [
  ["managed: 204, nothing runs", { FILELAYER_API_KEY: "placeholder", CRON_SECRET: "s3cret" }, "Bearer s3cret", 204, []],
  ["self-hosted, no header", { CRON_SECRET: "s3cret" }, undefined, 401, []],
  ["self-hosted, wrong secret", { CRON_SECRET: "s3cret" }, "Bearer nope", 401, []],
  ["self-hosted, secret plus one character", { CRON_SECRET: "s3cret" }, "Bearer s3cretx", 401, []],
  ["self-hosted, secret without Bearer", { CRON_SECRET: "s3cret" }, "s3cret", 401, []],
  ["self-hosted, no CRON_SECRET set", {}, "Bearer ", 401, []],
  ["self-hosted, empty CRON_SECRET", { CRON_SECRET: "" }, "Bearer ", 401, []],
  ["self-hosted, right secret: jobs", { CRON_SECRET: "s3cret" }, "Bearer s3cret", 200, ["jobs"]],
]) {
  calls.length = 0;
  const r = await cronResponse(req(auth), env, jobs);
  strictEqual(r.status, status, what);
  deepStrictEqual(calls, ran, what);
}
console.log("smoke: cron route answers ok");
