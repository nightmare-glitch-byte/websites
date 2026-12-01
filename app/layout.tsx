import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { CmsContentBoundary } from "@/components/cms-content-boundary";
import { CmsContentMessage } from "@/components/use-cms-content";
import { JetBrains_Mono, Manrope, Unbounded } from "next/font/google";
import { readPublicCmsContent } from "@/lib/public-cms";
import "./globals.css";
import { SiteShell } from "@/components/site-shell";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const unbounded = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin"],
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

const defaultMetadata: Metadata = {
  title: "AURA — Explore. Build. Innovate. | GTBIT Technical Society",
  description: "Official website of AURA, the technical society of GTBIT.",
};

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  try {
    const content = await readPublicCmsContent();
    return {
      ...defaultMetadata,
      description: content.about.description.trim() || defaultMetadata.description,
    };
  } catch (error) {
    console.error("Unable to load CMS content for page metadata.", error);
    return defaultMetadata;
  }
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${manrope.variable} ${unbounded.variable} ${jetBrainsMono.variable}`}
      data-scroll-behavior="smooth"
    >
      <body className="min-h-full">
        <SiteShell>
          <Suspense fallback={<main className="mx-auto max-w-7xl px-6 py-28"><CmsContentMessage loading /></main>}>
            <CmsContentBoundary>{children}</CmsContentBoundary>
          </Suspense>
        </SiteShell>
      </body>
    </html>
  );
}
