import { NextResponse, type NextRequest } from "next/server";
import { verifyCloudflareAccess } from "@/lib/cloudflare-access";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  if (!isAdminPage && pathname !== "/member" && !pathname.startsWith("/member/")) {
    return NextResponse.next();
  }

  const verification = await verifyCloudflareAccess(request.headers, isAdminPage ? "admin" : "member");
  if (verification.ok) return NextResponse.next();

  return NextResponse.json(
    { error: verification.message },
    { status: verification.status, headers: { "Cache-Control": "no-store" } },
  );
}

export const config = {
  matcher: ["/admin/:path*", "/member/:path*"],
};
