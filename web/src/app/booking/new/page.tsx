import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { BookingPage } from "@/features/booking/components/booking-page";
import { BookingSkeleton } from "@/features/booking/components/booking-skeleton";
import { BookingHeading } from "@/features/booking/components/venue-summary";

// Đặt sân (design booking 4.5). Riêng tư: layout /booking đặt noindex + AreaGate; chưa đăng nhập →
// proxy.ts chuyển /login?next=<đường dẫn + đủ tham số>. requireArea gọi ĐẦU TIÊN (Next render page
// song song với layout). Nội dung là client component: đọc ?courtId&date&start&duration từ URL.

export const metadata: Metadata = { title: "Đặt sân" };

export default async function Page() {
  const user = await requireArea("/booking/new");
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-4 lg:py-10">
          <BookingHeading />
          <BookingSkeleton />
        </div>
      }
    >
      <BookingPage user={user} />
    </Suspense>
  );
}
