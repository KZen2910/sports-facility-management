import { PAGE_SPACING } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { MyBookingsHeading } from "@/features/my-bookings/components/my-bookings-heading";
import { MyBookingsPage } from "@/features/my-bookings/components/my-bookings-page";
import { MyBookingsSkeleton } from "@/features/my-bookings/components/my-bookings-skeleton";

// Đơn của tôi (design my-account 4.1). Riêng tư: layout đặt noindex + AreaGate (chỉ Khách hàng);
// requireArea gọi ĐẦU TIÊN (Next render page song song với layout). Nội dung là client component:
// đọc ?tab&page từ URL, đổi tab / trang bằng pushState.

export const metadata: Metadata = { title: "Đơn của tôi" };

export default async function Page() {
  await requireArea("/account/bookings");
  return (
    <Suspense
      fallback={
        <div className={`mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
          <MyBookingsHeading />
          <MyBookingsSkeleton />
        </div>
      }
    >
      <MyBookingsPage />
    </Suspense>
  );
}
