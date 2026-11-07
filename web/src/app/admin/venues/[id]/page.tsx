import type { Metadata } from "next";
import { requireArea } from "@/features/auth/server";
import { VenueDetailView } from "@/features/venues/components/venue-detail";

export const metadata: Metadata = { title: "Chi tiết cụm sân" };

const MAX_INT_ID = 2_147_483_647;

/** "12" → 12; mã sai ("abc", "0", "1.5", quá lớn) → null để hiện "Không tìm thấy cụm sân". */
function parseId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id >= 1 && id <= MAX_INT_ID ? id : null;
}

export default async function Page({ params }: PageProps<"/admin/venues/[id]">) {
  await requireArea("/admin/venues");
  const { id } = await params;
  return <VenueDetailView id={parseId(id)} />;
}
