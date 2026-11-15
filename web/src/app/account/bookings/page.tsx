import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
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
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 lg:py-10">
          <h1 className="text-2xl font-semibold tracking-tight">Đơn của tôi</h1>
          <MyBookingsSkeleton />
        </div>
      }
    >
      <MyBookingsPage />
    </Suspense>
  );
}
