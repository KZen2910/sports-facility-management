import type { Metadata } from "next";
import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { requireArea } from "@/features/auth/server";
import { VenueForm } from "@/features/venues/components/venue-form";

export const metadata: Metadata = { title: "Thêm cụm sân" };

export default async function Page() {
  await requireArea("/admin/venues");
  return (
    <div className={`mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <PageHeader
        title="Thêm cụm sân"
        description="Cụm sân mới ở trạng thái đang hoạt động. Thêm sân con sau khi lưu."
        breadcrumbs={
          <Breadcrumbs
            items={[{ label: "Cụm sân", href: "/admin/venues" }, { label: "Thêm cụm" }]}
          />
        }
      />
      <VenueForm />
    </div>
  );
}
