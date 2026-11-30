import { Client } from "pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { defaultCmsContent, isCmsContent } from "@/lib/cms-content";
import type { CmsContent } from "@/lib/cms-content";

export async function withDatabase<T>(operation: (database: Client) => Promise<T>): Promise<T> {
  const connectionString =
    process.env.DATABASE_URL ||
    (await getCloudflareContext({ async: true })).env.HYPERDRIVE?.connectionString;
  if (!connectionString) {
    throw new Error("PostgreSQL is not configured. Set DATABASE_URL locally or bind Cloudflare Hyperdrive as HYPERDRIVE.");
  }

  const database = new Client({
    connectionString,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });
  let connected = false;
  try {
    await database.connect();
    connected = true;
    return await operation(database);
  } finally {
    if (connected) await database.end();
  }
}

export async function readCmsContent(): Promise<CmsContent> {
  return withDatabase(async (database) => {
    let result = await database.query<{ content_json: unknown }>(
      "SELECT content_json FROM site_content WHERE id = 1",
    );
    if (!result.rows[0]) {
      await database.query(
        "INSERT INTO site_content (id, content_json, updated_at) VALUES (1, $1::jsonb, $2) ON CONFLICT (id) DO NOTHING",
        [JSON.stringify(defaultCmsContent), Date.now()],
      );
      result = await database.query<{ content_json: unknown }>(
        "SELECT content_json FROM site_content WHERE id = 1",
      );
    }

    const content = result.rows[0]?.content_json;
    if (!isCmsContent(content)) {
      throw new Error("The PostgreSQL content database is missing valid initial content.");
    }
    return content;
  });
}

export async function writeCmsContent(content: CmsContent): Promise<void> {
  await withDatabase(async (database) => {
    const result = await database.query(
      "UPDATE site_content SET content_json = $1::jsonb, updated_at = $2 WHERE id = 1",
      [JSON.stringify(content), Date.now()],
    );
    if (!result.rowCount) throw new Error("The PostgreSQL content record is missing.");
  });
}
