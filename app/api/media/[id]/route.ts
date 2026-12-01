import { withDatabase } from "@/lib/database";
import { getMediaBucket } from "@/lib/media-bucket";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const result = await withDatabase((database) =>
    database.query<{ filename: string; mime_type: string }>(
      "SELECT filename, mime_type FROM media WHERE id = $1",
      [id],
    ),
  );
  const media = result.rows[0];
  if (!media || !/^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/i.test(media.filename)) {
    return new Response("Not found", { status: 404 });
  }

  const bucket = await getMediaBucket();
  const object = await bucket.get(`uploads/${media.filename}`);
  if (!object) return new Response("Not found", { status: 404 });

  return new Response(object.body, {
    headers: {
      "Content-Type": media.mime_type,
      "Content-Length": String(object.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
