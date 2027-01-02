"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// Better Auth accepts it only for the email it was sent to, once, and before it expires.
export function Accept({ id, email }: { id: string; email: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    setError(null);
    const r = await authClient.organization.acceptInvitation({ invitationId: id });
    setBusy(false);
    if (r.error) return setError(r.error.message ?? "That did not work.");
    // Accepting makes that organization the active one.
    router.push("/");
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <p>You are signed in as {email}.</p>
      <button className="whitespace-nowrap rounded border px-3 py-1 disabled:opacity-50" disabled={busy} onClick={() => void accept()}>
        {busy ? "Joining\u2026" : "Accept the invitation"}
      </button>
      <p className="text-sm text-red-600" role="alert">{error}</p>
    </section>
  );
}
