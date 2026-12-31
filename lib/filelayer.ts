import { filelayer, s3, disk } from "filelayer";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "./auth";
import { db, pool } from "./db";
import { member } from "./db/schema";
import { toRole } from "./roles";
import { publicUrl as appPublicUrl } from "./public-url";

// Who is asking: the Better Auth user of this session, in their active organization, with their role
// there read from the member table on this request (no cache, so a removal or a role change counts from
// the next request). No member row, no actor: every file route answers 401.
// Never from the URL, the body or a header the browser chooses.
export async function resolveActor() {
  const session = await auth.api.getSession({ headers: await headers() });
  const workspace = session?.session.activeOrganizationId;
  if (!session || !workspace) return null;
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, workspace), eq(member.userId, session.user.id)))
    .limit(1);
  if (!row) return null;
  return { user: session.user.id, workspace, role: toRole(row.role) };
}

// Two ways to run it, chosen by the environment:
// - FILELAYER_API_KEY set: Filelayer Managed keeps the file records and the files.
// - otherwise: this app's Postgres (DATABASE_URL, schema "filelayer") and an S3-compatible bucket (S3_*),
//   or, with no S3_ENDPOINT, a folder on this machine for local development only.
function storage() {
  if (process.env.S3_ENDPOINT) {
    return s3({
      endpoint: process.env.S3_ENDPOINT,
      bucket: process.env.S3_BUCKET!,
      region: process.env.S3_REGION ?? "auto",
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    });
  }
  if (process.env.NODE_ENV === "production") throw new Error("Set S3_ENDPOINT (or FILELAYER_API_KEY): the local folder is for development only.");
  return disk(".data/files");
}

const publicUrl = appPublicUrl();

export const fl = process.env.FILELAYER_API_KEY
  ? filelayer({ resolveActor, publicUrl })
  : filelayer({
      database: pool,
      storage: storage(),
      publicUrl,
      // Migrated in the deploy step (npm run migrate), never on a request.
      migrations: "deploy",
      resolveActor,
    });
