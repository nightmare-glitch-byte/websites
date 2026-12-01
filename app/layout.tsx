import type { Metadata } from "next";
import { CmsContentProvider } from "@/components/use-cms-content";
import { JetBrains_Mono, Manrope, Unbounded } from "next/font/google";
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

export const metadata: Metadata = {
  title: "AURA — Explore. Build. Innovate. | GTBIT Technical Society",
  description: "Official website of AURA, the technical society of GTBIT.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${manrope.variable} ${unbounded.variable} ${jetBrainsMono.variable}`}
      data-scroll-behavior="smooth"
    >
      <body className="min-h-full">
        <CmsContentProvider initialContent={null}>
          <SiteShell>{children}</SiteShell>
        </CmsContentProvider>
      </body>
    </html>
  );
}
