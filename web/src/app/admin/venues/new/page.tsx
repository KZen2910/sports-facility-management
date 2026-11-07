import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireArea } from "@/features/auth/server";
import { VenueForm } from "@/features/venues/components/venue-form";

export const metadata: Metadata = { title: "Thêm cụm sân" };

export default async function Page() {
  await requireArea("/admin/venues");
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-6 lg:py-8">
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/venues"
          className="flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Danh sách cụm sân
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Thêm cụm sân</h1>
        <p className="text-sm text-muted-foreground">
          Cụm sân mới ở trạng thái đang hoạt động. Thêm sân con sau khi lưu.
        </p>
      </div>
      <VenueForm />
    </div>
  );
}
