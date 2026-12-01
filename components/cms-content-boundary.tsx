import type { ReactNode } from "react";
import { connection } from "next/server";
import { CmsContentProvider } from "@/components/use-cms-content";
import type { CmsContent } from "@/lib/cms-content";
import { readPublicCmsContent } from "@/lib/public-cms";

export async function CmsContentBoundary({ children }: { children: ReactNode }) {
  await connection();
  let content: CmsContent | null = null;
  let initialError = "";
  try {
    content = await readPublicCmsContent();
  } catch (error) {
    console.error("Unable to load AURA content for server rendering.", error);
    initialError = "Published content is unavailable.";
  }

  return (
    <CmsContentProvider initialContent={content} initialError={initialError}>
      {children}
    </CmsContentProvider>
  );
}
