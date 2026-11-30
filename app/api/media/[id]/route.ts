import { DeleteObjectCommand, GetObjectCommand, NoSuchKey } from "@aws-sdk/client-s3";
import { withDatabase } from "@/lib/database";
import { isCmsContent } from "@/lib/cms-content";
import { errorResponse, hasSameOrigin, requireUser } from "@/lib/http";
import { getObjectStorage } from "@/lib/object-storage";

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

  const { client, bucket } = getObjectStorage();
  let object;
  try {
    object = await client.send(new GetObjectCommand({
      Bucket: bucket,
      Key: `uploads/${media.filename}`,
    }));
  } catch (error) {
    if (error instanceof NoSuchKey) return new Response("Not found", { status: 404 });
    throw error;
  }
  if (!object.Body) return new Response("Not found", { status: 404 });

  const image = await object.Body.transformToByteArray();
  const responseBody = new ArrayBuffer(image.byteLength);
  new Uint8Array(responseBody).set(image);
  return new Response(responseBody, {
    headers: {
      "Content-Type": media.mime_type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);
  const user = await requireUser("admin");
  if (!user) return errorResponse("Administrator login is required to delete images.", 401);

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorResponse("The image identifier is invalid.", 400);

  const outcome = await withDatabase(async (database) => {
    await database.query("BEGIN");
    try {
      const contentResult = await database.query<{ content_json: unknown }>(
        "SELECT content_json FROM site_content WHERE id = 1 FOR UPDATE",
      );
      const mediaResult = await database.query<{ filename: string }>(
        "SELECT filename FROM media WHERE id = $1 FOR UPDATE",
        [id],
      );
      const media = mediaResult.rows[0];
      if (!media) {
        await database.query("ROLLBACK");
        return "missing";
      }

      const content = contentResult.rows[0]?.content_json;
      if (!isCmsContent(content)) throw new Error("The PostgreSQL content database is missing valid content.");
      const imagePath = `/api/media/${id}`;
      const isReferenced = [
        ...content.galleryItems,
        ...content.aurathonEditions,
        ...content.team,
        ...(content.teamArchiveMembers ?? []),
      ]
        .some((item) => item.image === imagePath);
      if (isReferenced) {
        await database.query("ROLLBACK");
        return "referenced";
      }

      const { client, bucket } = getObjectStorage();
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: `uploads/${media.filename}` }));
      await database.query("DELETE FROM media WHERE id = $1", [id]);
      await database.query("COMMIT");
      return "deleted";
    } catch (error) {
      await database.query("ROLLBACK");
      throw error;
    }
  });

  if (outcome === "missing") return errorResponse("This image was not found.", 404);
  if (outcome === "referenced") {
    return errorResponse("Remove this image from saved website content before deleting it.", 409);
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
