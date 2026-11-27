import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Dumbbell, Goal, Volleyball } from "lucide-react";
import { FeaturedVenues } from "@/features/browse/components/featured-venues";
import { SearchForm } from "@/features/browse/components/search-form";
import { getSports } from "@/features/browse/server";
import { normalizeSportName } from "@/features/browse/sport-image";
import type { PublicSport } from "@/features/browse/types";
import { siteConfig } from "@/lib/site";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { cn } from "@/lib/utils";

// Trang chủ (design venue-browse 4.2, Figma trang-chu). Không ISR: CI build không có API (TL-3) nên
// render mỗi request, dữ liệu API nằm trong data cache của Next (môn 5 phút, cụm nổi bật 60 giây).
// Cụm nổi bật KHÔNG bọc Suspense (BUG-02, BUG-03): thẻ có sẵn trong HTML ban đầu (tắt JS vẫn thấy) và
// ảnh LCP (thẻ đầu) được trình duyệt tải ngay, không chờ đoạn stream sau. Dữ liệu nằm trong data
// cache nên trang không chờ API thật trừ lần đầu sau khởi động.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: `${siteConfig.name} – Đặt sân bóng đá mini, pickleball, cầu lông online` },
  description: siteConfig.description,
  alternates: { canonical: "/" },
};

const SPORT_CARDS = [
  {
    name: "Bóng đá mini",
    description: "Sân 5 và 7 người, cỏ nhân tạo, có đèn đá tối.",
    icon: Goal,
  },
  {
    name: "Pickleball",
    description: "Sân tiêu chuẩn, đặt theo giờ cho nhóm 2–4 người.",
    icon: Volleyball,
  },
  {
    name: "Cầu lông",
    description: "Sân trong nhà, thảm chuyên dụng, đặt định kỳ hằng tuần.",
    icon: Dumbbell,
  },
] as const;

/** Ô chọn môn khi /api/sports lỗi: chỉ còn "Tất cả môn", không chặn tìm (design 4.2). */
async function loadSports(): Promise<PublicSport[]> {
  try {
    return await getSports();
  } catch {
    return [];
  }
}

/** Thẻ môn → /venues?sport=<id>, id khớp theo tên môn (TL-5); không khớp → /venues. */
const sportHref = (name: string, sports: readonly PublicSport[]): string => {
  const key = normalizeSportName(name);
  const sport = sports.find((s) => normalizeSportName(s.name) === key);
  return sport ? `/venues?sport=${sport.id}` : "/venues";
};

export default async function HomePage() {
  const sports = await loadSports();

  return (
    <div className="flex flex-col gap-10 pb-10 lg:gap-14 lg:pb-14">
      <section aria-labelledby="hero-title" className="bg-muted">
        <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-6 py-8 lg:py-14")}>
          <div className="flex flex-col gap-2">
            <h1
              id="hero-title"
              className="text-2xl leading-8 font-bold tracking-tight text-balance lg:text-4xl lg:leading-11"
            >
              Đặt sân thể thao online, xem giờ trống ngay
            </h1>
            {/* Nền hero là muted: muted-foreground chỉ đạt 4,34:1, neutral-600 đạt 7:1 (BUG-05) */}
            <p className="max-w-2xl text-base text-neutral-600">{siteConfig.description}</p>
          </div>
          <SearchForm sports={sports} />
        </div>
      </section>

      <div className={cn(PUBLIC_CONTAINER_CLASS, "flex flex-col gap-10 lg:gap-14")}>
        <FeaturedVenues />

        <section aria-labelledby="sports-title" className="flex flex-col gap-4">
          <h2 id="sports-title" className="text-xl leading-7 font-semibold">
            Các môn có thể đặt
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {SPORT_CARDS.map(({ name, description, icon: Icon }) => (
              <li key={name}>
                <Link
                  href={sportHref(name, sports)}
                  className="flex h-full flex-col gap-2 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Icon className="size-6 text-emerald-700" aria-hidden="true" />
                  <h3 className="text-base font-semibold">{name}</h3>
                  <p className="text-sm text-muted-foreground">{description}</p>
                  <span className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-medium">
                    Xem sân {name.toLocaleLowerCase("vi")}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
