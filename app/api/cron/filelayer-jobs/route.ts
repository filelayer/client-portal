import { fl } from "@/lib/filelayer";
import { cronResponse } from "@/lib/cron";

// Called on a schedule (vercel.json crons) with Authorization: Bearer <CRON_SECRET>.
// Outside the handler's mount: the secret is the only way in (lib/cron.ts).
export const maxDuration = 60;

export async function GET(request: Request) {
  return cronResponse(request, process.env, async () => {
    const { purged, expired, orphans } = await fl.jobs.run();
    return { purged, expired, orphans };
  });
}
