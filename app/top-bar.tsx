"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// The organization the files belong to, a way to switch it, and sign out.
export function TopBar() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { data: organizations } = authClient.useListOrganizations();
  if (!session) return null;
  const active = session.session.activeOrganizationId ?? "";

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {organizations && organizations.length > 0 && (
        <select
          aria-label="Organization"
          value={active}
          onChange={async (e) => {
            await authClient.organization.setActive({ organizationId: e.target.value });
            router.refresh();
          }}
          className="rounded border px-1 py-0.5"
        >
          {!active && <option value="">Choose an organization</option>}
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
      {active && <Link href="/members" className="underline">Members</Link>}
      <span className="opacity-70">{session.user.email}</span>
      <button
        className="whitespace-nowrap rounded border px-2 py-1"
        onClick={async () => {
          await authClient.signOut();
          router.push("/");
          router.refresh();
        }}
      >
        Sign out
      </button>
    </div>
  );
}
