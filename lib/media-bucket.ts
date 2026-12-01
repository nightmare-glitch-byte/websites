import { getCloudflareContext } from "@opennextjs/cloudflare";

export async function getMediaBucket() {
  const bucket = (await getCloudflareContext({ async: true })).env.MEDIA_BUCKET;
  if (!bucket) throw new Error("The MEDIA_BUCKET R2 binding is not configured.");
  return bucket;
}
