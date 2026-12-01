import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { withDatabase } from "@/lib/database";
import { errorResponse, hasSameOrigin, requireUser } from "@/lib/http";
import { getObjectStorage } from "@/lib/object-storage";
import { requireCloudflareAccess } from "@/lib/cloudflare-access";

const MAX_COMPLETION_REQUEST_BYTES = 1024;

function detectImage(buffer: Uint8Array) {
  if (buffer.length >= 8 && Buffer.from(buffer).subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 12 &&
    Buffer.from(buffer).toString("ascii", 0, 4) === "RIFF" &&
    Buffer.from(buffer).toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.length >= 6 && ["GIF87a", "GIF89a"].includes(Buffer.from(buffer).toString("ascii", 0, 6))) {
    return "image/gif";
  }
  return null;
}

function isMissingObject(error: unknown) {
  return Boolean(
    error &&
      typeof error === "object" &&
      (("name" in error && ["NotFound", "NoSuchKey"].includes(String(error.name))) ||
        ("$metadata" in error &&
          error.$metadata &&
          typeof error.$metadata === "object" &&
          "httpStatusCode" in error.$metadata &&
          error.$metadata.httpStatusCode === 404)),
  );
}

export async function POST(request: Request) {
  const accessError = await requireCloudflareAccess(request.headers, "admin");
  if (accessError) return accessError;
  if (!hasSameOrigin(request)) return errorResponse("Request origin is not allowed.", 403);
  const user = await requireUser("admin");
  if (!user) return errorResponse("Administrator login is required to complete image uploads.", 401);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_COMPLETION_REQUEST_BYTES) {
    return errorResponse("The upload completion request is too large.", 413);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("The upload completion request is invalid.", 400);
  }
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) {
    return errorResponse("The upload completion request is invalid.", 400);
  }

  const pendingResult = await withDatabase((database) =>
    database.query<{
      filename: string;
      mime_type: string;
      size_bytes: string;
    }>(
      `SELECT filename, mime_type, size_bytes
       FROM pending_media_uploads
       WHERE id = $1 AND user_id = $2 AND expires_at > $3`,
      [body.id, user.id, Date.now()],
    ),
  );
  const pending = pendingResult.rows[0];
  if (!pending) return errorResponse("This upload has expired or is no longer available. Choose the image again.", 410);

  const { client, bucket } = getObjectStorage();
  const key = `uploads/${pending.filename}`;
  let object;
  try {
    object = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    if (isMissingObject(error)) return errorResponse("The image has not finished uploading.", 409);
    throw error;
  }

  if (
    object.ContentLength !== Number(pending.size_bytes) ||
    object.ContentType !== pending.mime_type
  ) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    await withDatabase((database) =>
      database.query("DELETE FROM pending_media_uploads WHERE id = $1", [body.id]),
    );
    return errorResponse("The uploaded image size or type did not match the selected file.", 415);
  }

  let signatureObject;
  try {
    signatureObject = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-11" }),
    );
  } catch (error) {
    if (isMissingObject(error)) return errorResponse("The uploaded image is no longer available.", 409);
    throw error;
  }
  if (!signatureObject.Body) throw new Error("Object storage returned no image signature bytes.");
  const actualMimeType = detectImage(await signatureObject.Body.transformToByteArray());
  if (actualMimeType !== pending.mime_type) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    await withDatabase((database) =>
      database.query("DELETE FROM pending_media_uploads WHERE id = $1", [body.id]),
    );
    return errorResponse("The uploaded file content does not match a supported image format.", 415);
  }

  const completed = await withDatabase(async (connection) => {
    await connection.query("BEGIN");
    let transactionOpen = true;
    try {
      const locked = await connection.query(
        `SELECT id FROM pending_media_uploads
         WHERE id = $1 AND user_id = $2 AND expires_at > $3
         FOR UPDATE`,
        [body.id, user.id, Date.now()],
      );
      if (!locked.rowCount) {
        await connection.query("ROLLBACK");
        transactionOpen = false;
        return false;
      }

      await connection.query(
        `INSERT INTO media (id, filename, mime_type, size_bytes, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [body.id, pending.filename, pending.mime_type, Number(pending.size_bytes), Date.now()],
      );
      await connection.query("DELETE FROM pending_media_uploads WHERE id = $1", [body.id]);
      await connection.query("COMMIT");
      transactionOpen = false;
      return true;
    } catch (error) {
      if (transactionOpen) await connection.query("ROLLBACK");
      throw error;
    }
  });
  if (!completed) return errorResponse("This upload has already been completed or expired.", 409);

  return Response.json({
    id: body.id,
    url: `/api/media/${body.id}`,
    mimeType: pending.mime_type,
  });
}
