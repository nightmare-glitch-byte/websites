import { readCmsContent } from "@/lib/database";

export async function GET() {
  return Response.json(
    { content: await readCmsContent() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
