import { withDatabase } from "@/lib/database";
import { getEventGalleryItems, isCmsContent, type CmsContent } from "@/lib/cms-content";
import { errorResponse, hasSameOrigin, requireUser } from "@/lib/http";
import { getMediaBucket } from "@/lib/media-bucket";

function getMediaId(image: string) {
  return /^\/api\/media\/([0-9a-f-]{36})$/i.exec(image)?.[1] ?? "";
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);
  const user = await requireUser("admin");
  if (!user) return errorResponse("Administrator login is required to delete event albums.", 401);

  const { id } = await context.params;
  if (!id || id.length > 100) return errorResponse("The event identifier is invalid.", 400);

  const bucket = await getMediaBucket();
  const outcome = await withDatabase(async (database) => {
    await database.query("BEGIN");
    let transactionOpen = true;
    try {
      const contentResult = await database.query<{ content_json: unknown }>(
        "SELECT content_json FROM site_content WHERE id = 1 FOR UPDATE",
      );
      const content = contentResult.rows[0]?.content_json;
      if (!isCmsContent(content)) throw new Error("The PostgreSQL content database is missing valid content.");

      const event = content.events.find((item) => item.id === id);
      if (!event) {
        await database.query("ROLLBACK");
        transactionOpen = false;
        return "missing" as const;
      }
      const folder = event.galleryFolder?.trim();
      const albumItems = getEventGalleryItems(event, content.events, content.galleryItems);
      if (!folder && albumItems.length === 0) {
        await database.query("ROLLBACK");
        transactionOpen = false;
        return "no-album" as const;
      }

      const albumItemSet = new Set(albumItems);
      const galleryItems = content.galleryItems.filter((item) => !albumItemSet.has(item));
      const events = content.events.map((item) => {
        if (item.id !== event.id) return item;
        const eventWithoutAlbum = { ...item };
        delete eventWithoutAlbum.galleryFolder;
        delete eventWithoutAlbum.galleryCoverImage;
        return eventWithoutAlbum;
      });
      const galleryCategories = folder
        ? content.galleryCategories.filter((category) => {
            if (category.toLowerCase() !== folder.toLowerCase()) return true;
            return galleryItems.some((item) => item.category.trim().toLowerCase() === folder.toLowerCase()) ||
              events.some((item) => item.galleryFolder?.trim().toLowerCase() === folder.toLowerCase());
          })
        : content.galleryCategories;
      const nextContent: CmsContent = { ...content, galleryItems, events, galleryCategories };

      const remainingImages = [
        ...galleryItems,
        ...content.aurathonEditions,
        ...content.team,
        ...(content.teamArchiveMembers ?? []),
        ...(content.founder ? [content.founder] : []),
      ].map((item) => item.image);
      remainingImages.push(...events.map((item) => item.galleryCoverImage ?? ""));
      const orphanedMediaIds = [...new Set(
        albumItems
          .map((item) => getMediaId(item.image))
          .filter((mediaId) => mediaId && !remainingImages.includes(`/api/media/${mediaId}`)),
      )];

      let filenames: string[] = [];
      if (orphanedMediaIds.length) {
        const deletedMedia = await database.query<{ filename: string }>(
          "DELETE FROM media WHERE id = ANY($1::text[]) RETURNING filename",
          [orphanedMediaIds],
        );
        filenames = deletedMedia.rows.map(({ filename }) => filename);
        if (filenames.some((filename) => !/^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/i.test(filename))) {
          throw new Error("The media database contains an invalid storage filename.");
        }
      }

      await database.query(
        "UPDATE site_content SET content_json = $1::jsonb, updated_at = $2 WHERE id = 1",
        [JSON.stringify(nextContent), Date.now()],
      );
      await database.query("COMMIT");
      transactionOpen = false;
      return { status: "deleted" as const, filenames };
    } catch (error) {
      if (transactionOpen) await database.query("ROLLBACK");
      throw error;
    }
  });

  if (outcome === "missing") return errorResponse("This event was not found.", 404);
  if (outcome === "no-album") return errorResponse("This event does not have an album to delete.", 409);

  for (const filename of outcome.filenames) {
    await bucket.delete(`uploads/${filename}`);
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
