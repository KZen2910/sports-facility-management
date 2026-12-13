import type { Metadata } from "next";
import { NotificationsPage } from "@/features/account/notifications/notifications-page";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Thông báo" };

export default async function Page() {
  await requireArea("/account/notifications");
  return <NotificationsPage />;
}
