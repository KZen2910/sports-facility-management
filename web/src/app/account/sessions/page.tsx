import type { Metadata } from "next";
import { SessionsPage } from "@/features/account/sessions/sessions-page";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Phiên đăng nhập" };

export default async function Page() {
  await requireArea("/account");
  return <SessionsPage />;
}
