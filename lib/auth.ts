import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import * as schema from "./db/schema";
import { member } from "./db/schema";
import { publicUrl } from "./public-url";

// Accounts and organizations: Better Auth, with email and password and its organization plugin.
// BETTER_AUTH_SECRET signs the session cookie. BETTER_AUTH_URL (or FILELAYER_PUBLIC_URL) is the app's
// address, used in invitation links.
export const appUrl = process.env.BETTER_AUTH_URL ?? publicUrl() ?? "http://localhost:3000";

export const auth = betterAuth({
  baseURL: appUrl,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true },
  telemetry: { enabled: false },
  plugins: [
    organization({
      // No email is sent in this version: the person who invites gets the link on screen, and only there
      // (never in the server log, which on a hosting platform the whole team, or a log integration, reads).
      // To send it by email, add sendInvitationEmail with your provider's call, and then turn on
      // requireEmailVerificationOnInvitation below.
      //
      // Known limit of this version: sign-up does not verify email addresses, so until an invitation is
      // accepted its link works like a key. Whoever holds it can create an account with the invited email,
      // if none exists yet, and accept it (Better Auth compares the invitation's email with the session's,
      // and with its default opaque ids does not ask for a verified one). Kept off on purpose, because
      // with no email sent nobody could verify; scripts/e2e.mjs shows the limit as it is today.
      requireEmailVerificationOnInvitation: false,
      organizationHooks: {
        // Better Auth adds a membership for every accepted invitation. Someone who is already a member
        // gets a plain refusal here; two invitations accepted at the same instant are held by the unique
        // index on member (organization, user), which lets only one of them in.
        beforeAcceptInvitation: async ({ invitation, user }) => {
          const [row] = await db
            .select({ id: member.id })
            .from(member)
            .where(and(eq(member.organizationId, invitation.organizationId), eq(member.userId, user.id)))
            .limit(1);
          if (row) throw new APIError("BAD_REQUEST", { message: "You are already a member of this organization." });
        },
      },
    }),
    // Lets server actions set the session cookie. Must stay the last plugin.
    nextCookies(),
  ],
});
