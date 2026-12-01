import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { withDatabase } from "@/lib/database";
import { errorResponse, hasSameOrigin, requireUser } from "@/lib/http";
import { getObjectStorage } from "@/lib/object-storage";
import { requireCloudflareAccess } from "@/lib/cloudflare-access";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const UPLOAD_URL_LIFETIME_SECONDS = 300;
const IMAGE_FORMATS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

function isImageMimeType(value: unknown): value is keyof typeof IMAGE_FORMATS {
  return typeof value === "string" && Object.hasOwn(IMAGE_FORMATS, value);
}

export async function POST(request: Request) {
  const accessError = await requireCloudflareAccess(request.headers, "admin");
  if (accessError) return accessError;
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);
  const user = await requireUser("admin");
  if (!user) return errorResponse("Administrator login is required to upload images.", 401);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4 * 1024) return errorResponse("The upload request is too large.", 413);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("The upload request is invalid.", 400);
  }
  if (!body || typeof body !== "object") return errorResponse("The upload request is invalid.", 400);

  const { mimeType, size } = body as Record<string, unknown>;
  if (!isImageMimeType(mimeType) || typeof size !== "number" || !Number.isSafeInteger(size)) {
    return errorResponse("Choose a PNG, JPEG, WebP, or GIF image.", 415);
  }
  if (size < 1 || size > MAX_IMAGE_SIZE) return errorResponse("Choose an image no larger than 10 MB.", 413);

  const { client, bucket } = getObjectStorage();
  const now = Date.now();
  const expired = await withDatabase((database) =>
    database.query<{ id: string; filename: string }>(
      "SELECT id, filename FROM pending_media_uploads WHERE expires_at <= $1 ORDER BY expires_at LIMIT 100",
      [now],
    ),
  );
  for (const pending of expired.rows) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: `uploads/${pending.filename}` }));
  }
  if (expired.rowCount) {
    await withDatabase((database) =>
      database.query(
        "DELETE FROM pending_media_uploads WHERE id = ANY($1::text[])",
        [expired.rows.map((pending) => pending.id)],
      ),
    );
  }

  const id = randomUUID();
  const filename = `${id}.${IMAGE_FORMATS[mimeType]}`;
  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: `uploads/${filename}`,
      ContentType: mimeType,
    }),
    { expiresIn: UPLOAD_URL_LIFETIME_SECONDS },
  );

  await withDatabase((database) =>
    database.query(
      `INSERT INTO pending_media_uploads
         (id, user_id, filename, mime_type, size_bytes, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, user.id, filename, mimeType, size, now, now + UPLOAD_URL_LIFETIME_SECONDS * 1000],
    ),
  );

  return Response.json({
    id,
    uploadUrl,
    headers: { "Content-Type": mimeType },
    expiresIn: UPLOAD_URL_LIFETIME_SECONDS,
  }, { headers: { "Cache-Control": "no-store" } });
}
