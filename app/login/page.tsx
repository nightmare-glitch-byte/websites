import { connection } from "next/server";
import { MemberAuthForm } from "@/components/member-auth-form";
import { isPublicRegistrationEnabled } from "@/lib/public-registration";

export const instant = false;

export default async function LoginPage() {
  await connection();
  return <MemberAuthForm registrationEnabled={isPublicRegistrationEnabled()} />;
}
