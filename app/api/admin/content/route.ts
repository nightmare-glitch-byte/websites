import { writeCmsContent } from "@/lib/database";
import { errorResponse, hasSameOrigin, requireUser, validateCmsPayload } from "@/lib/http";
import { getAurathonEditionMediaPaths, getEventGalleryItems, isCmsContent } from "@/lib/cms-content";

export async function PUT(request: Request) {
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);
  const user = await requireUser("admin");
  if (!user) return errorResponse("Administrator login is required to update site content.", 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("The content update is not valid JSON.", 400);
  }
  const content = body && typeof body === "object" ? (body as Record<string, unknown>).content : null;
  if (!isCmsContent(content) || !validateCmsPayload(content)) {
    return errorResponse("The content update is invalid or exceeds the allowed size.", 400);
  }

  const validCategories = new Set(content.galleryCategories);
  if (content.galleryItems.some((item) => !validCategories.has(item.category))) {
    return errorResponse("Move gallery photos to an active folder before removing that folder.", 400);
  }
  if (content.events.some((event) => event.galleryFolder && !validCategories.has(event.galleryFolder))) {
    return errorResponse("Choose an active gallery folder for each linked event.", 400);
  }

  const validImagePath = (image: string) => !image || image.startsWith("/api/media/");
  if (
    [
      ...content.galleryItems,
      ...content.team,
      ...(content.teamArchiveMembers ?? []),
      ...(content.founder ? [content.founder] : []),
    ].some(
      (item) => !validImagePath(item.image),
    ) ||
    content.aurathonEditions.some((edition) => getAurathonEditionMediaPaths(edition).some((image) => !validImagePath(image)))
  ) {
    return errorResponse("Upload images using the admin editor before saving them.", 400);
  }
  if (content.events.some((event) => event.poster && !validImagePath(event.poster))) {
    return errorResponse("Upload event posters using the admin editor before saving them.", 400);
  }
  if (content.events.some((event) => event.galleryCoverImage && !validImagePath(event.galleryCoverImage))) {
    return errorResponse("Upload the album cover using the admin editor before saving it.", 400);
  }
  if (
    content.events.some(
      (event) =>
        event.galleryCoverImage &&
        !getEventGalleryItems(event, content.events, content.galleryItems).some(
          (item) => item.image === event.galleryCoverImage,
        ),
    )
  ) {
    return errorResponse("Choose an album cover from that event’s uploaded photos.", 400);
  }

  const saved = await writeCmsContent(content);
  if (!saved) return errorResponse("One or more selected images are not present in local media storage.", 400);
  return Response.json({ content });
}
