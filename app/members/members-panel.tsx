"use client";

import { useCallback, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

// What getFullOrganization answers, the fields this page reads.
type Full = {
  name: string;
  members: { id: string; userId: string; role: string; user: { name: string; email: string } }[];
  invitations: { id: string; email: string; role: string | null; status: string; expiresAt: Date | string }[];
};

const button = "whitespace-nowrap rounded border px-2 py-1 disabled:opacity-50";

// The members of the active organization and its open invitations. Better Auth checks every change on the
// server: owners and admins may invite, change roles and remove; a member may not.
export function MembersPanel({ me }: { me: string }) {
  const [org, setOrg] = useState<Full | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await authClient.organization.getFullOrganization();
    if (r.error) return setError(r.error.message ?? "Could not load the organization.");
    setOrg(r.data as Full | null);
  }, []);

  useEffect(() => {
    let live = true;
    authClient.organization.getFullOrganization().then((r) => {
      if (!live) return;
      if (r.error) setError(r.error.message ?? "Could not load the organization.");
      else setOrg(r.data as Full | null);
    });
    return () => {
      live = false;
    };
  }, []);

  async function run(action: () => Promise<{ error: { message?: string } | null }>) {
    setBusy(true);
    setError(null);
    const r = await action();
    if (r.error) setError(r.error.message ?? "That did not work.");
    await load();
    setBusy(false);
    return !r.error;
  }

  async function invite(form: FormData) {
    const email = String(form.get("email")).trim();
    const role = String(form.get("role")) as "member" | "admin";
    setBusy(true);
    setError(null);
    const r = await authClient.organization.inviteMember({ email, role });
    setBusy(false);
    if (r.error) return setError(r.error.message ?? "That did not work.");
    // No email is sent: the link is for you to pass on, to that person only. Until it is accepted it works
    // like a key: whoever holds it can sign up with the invited email and join (see lib/auth.ts).
    setLink(`${window.location.origin}/accept-invitation/${r.data.id}`);
    await load();
  }

  if (!org) return <p className="text-sm text-red-600" role="alert">{error ?? "Loading\u2026"}</p>;

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Members of {org.name}</h1>
        <ul className="divide-y divide-black/10 rounded border border-black/10 text-sm dark:divide-white/15 dark:border-white/15">
          {org.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span>
                {m.user.name} <span className="opacity-70">{m.user.email}</span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Role of ${m.user.email}`}
                  value={m.role}
                  disabled={busy || m.userId === me}
                  onChange={(e) => void run(() => authClient.organization.updateMemberRole({ memberId: m.id, role: e.target.value as "member" | "admin" | "owner" }))}
                  className="rounded border px-1 py-0.5"
                >
                  <option value="member">member</option>
                  <option value="admin">admin</option>
                  <option value="owner">owner</option>
                  {!["member", "admin", "owner"].includes(m.role) && <option value={m.role}>{m.role}</option>}
                </select>
                {m.userId !== me && confirmRemove !== m.id && (
                  <button className={button} disabled={busy} onClick={() => setConfirmRemove(m.id)}>
                    Remove
                  </button>
                )}
                {confirmRemove === m.id && (
                  <>
                    <span>They lose access to this organization&apos;s documents at once. Remove?</span>
                    <button className={button} disabled={busy} onClick={() => void run(() => authClient.organization.removeMember({ memberIdOrEmail: m.id })).then(() => setConfirmRemove(null))}>
                      Yes, remove
                    </button>
                    <button className={button} disabled={busy} onClick={() => setConfirmRemove(null)}>
                      Keep
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Invite someone</h2>
        <form action={invite} className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Email
            <input name="email" type="email" required spellCheck={false} className="mt-1 block rounded border px-2 py-1" />
          </label>
          <label className="text-sm">
            Role
            <select name="role" defaultValue="member" className="mt-1 block rounded border px-1 py-1">
              <option value="member">member</option>
              <option value="admin">admin</option>
            </select>
          </label>
          <button type="submit" disabled={busy} className={button}>
            {busy ? "Working\u2026" : "Invite"}
          </button>
        </form>
        {link && (
          <p className="text-xs">
            Invitation link, for you to send: <span className="break-all" translate="no">{link}</span>
            <br />
            Send it to that person only, not in a shared chat or an issue: until it is accepted, whoever has it can sign up with that email and join.
          </p>
        )}
        <p className="text-sm text-red-600" role="alert">{error}</p>
        {org.invitations.filter((i) => i.status === "pending").length > 0 && (
          <ul className="space-y-1 text-sm">
            {org.invitations
              .filter((i) => i.status === "pending")
              .map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2">
                  <span>{i.email}</span>
                  <span className="text-xs opacity-70">{i.role}, until {new Date(i.expiresAt).toLocaleString()}</span>
                  <button className={button} disabled={busy} onClick={() => void run(() => authClient.organization.cancelInvitation({ invitationId: i.id }))}>
                    Cancel
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>
    </div>
  );
}
