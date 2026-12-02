import { withDatabase } from "@/lib/database";
import { getAurathonEditionMediaPaths, isCmsContent } from "@/lib/cms-content";
import { errorResponse, hasSameOrigin, requireUser } from "@/lib/http";
import { getMediaBucket } from "@/lib/media-bucket";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);
  const user = await requireUser("admin");
  if (!user) return errorResponse("Administrator login is required to delete images.", 401);

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorResponse("The image identifier is invalid.", 400);

  const bucket = await getMediaBucket();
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
        ...(content.founder ? [content.founder] : []),
      ]
        .some((item) => item.image === imagePath) ||
        content.events.some((event) => event.poster === imagePath) ||
        content.aurathonEditions.some((edition) => getAurathonEditionMediaPaths(edition).includes(imagePath));
      if (isReferenced) {
        await database.query("ROLLBACK");
        return "referenced";
      }

      await database.query("DELETE FROM media WHERE id = $1", [id]);
      await database.query("COMMIT");
      return { status: "deleted" as const, filename: media.filename };
    } catch (error) {
      await database.query("ROLLBACK");
      throw error;
    }
  });

  if (outcome === "missing") return errorResponse("This image was not found.", 404);
  if (outcome === "referenced") {
    return errorResponse("Remove this image from saved website content before deleting it.", 409);
  }

  await bucket.delete(`uploads/${outcome.filename}`);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
