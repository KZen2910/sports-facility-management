import type { Metadata } from "next";
import { AiPage } from "@/features/account/components/ai-page";
import { requireArea } from "@/features/auth/server";
import { getSiteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Kết nối ứng dụng AI" };

export default async function Page() {
  const user = await requireArea("/account");
  return <AiPage role={user.role} siteUrl={getSiteUrl()} />;
}
