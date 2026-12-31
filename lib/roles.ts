// Better Auth's organization roles, mapped to Filelayer's. A member's role can be a comma-separated
// list ("member,admin"): the strongest known one counts. A role this map does not know gives nothing,
// and a member with no known role gets no access (role null).
export type Role = "viewer" | "member" | "admin" | "owner";

export const ROLES: Record<string, Role> = { owner: "owner", admin: "admin", member: "member" };

const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function toRole(value: string | null | undefined): Role | null {
  let best: Role | null = null;
  for (const part of (value ?? "").split(",")) {
    const name = part.trim();
    if (!Object.hasOwn(ROLES, name)) continue;
    const role = ROLES[name];
    if (best === null || RANK[role] > RANK[best]) best = role;
  }
  return best;
}
