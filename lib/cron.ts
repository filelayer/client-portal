import { createHash, timingSafeEqual } from "node:crypto";

// What app/api/cron/filelayer-jobs answers, with its work passed in so it can be tested without a network.
// - Managed: the service runs the jobs itself, every hour; 204 and nothing else.
// - Self-hosted: the request must carry Authorization: Bearer <CRON_SECRET>, or 401 and nothing runs;
//   then jobs.run (purges, expiries, abandoned uploads). Its answer is counts alone.
export async function cronResponse(
  request: Request,
  env: Record<string, string | undefined>,
  jobs: () => Promise<Record<string, unknown>>,
): Promise<Response> {
  if (env.FILELAYER_API_KEY) return new Response(null, { status: 204, headers: { "x-filelayer-cron": "managed" } });
  const secret = env.CRON_SECRET;
  // Compared as hashes of equal length, in constant time.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const given = digest(request.headers.get("authorization") ?? "");
  if (!secret || !timingSafeEqual(given, digest(`Bearer ${secret}`))) {
    // The header tells npx filelayer check this 401 is the route's, not a middleware's.
    return new Response(null, { status: 401, headers: { "x-filelayer-cron": "refused" } });
  }
  return Response.json(await jobs());
}
