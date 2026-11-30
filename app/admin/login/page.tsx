import { connection } from "next/server";
import { redirect } from "next/navigation";
import { MemberAuthForm } from "@/components/member-auth-form";
import { getCurrentUser } from "@/lib/auth";

export const instant = false;

export default async function AdminLoginPage() {
  await connection();
  const user = await getCurrentUser();
  if (user?.role === "admin") redirect("/admin/dashboard");

  return <MemberAuthForm registrationEnabled={false} adminOnly />;
}
