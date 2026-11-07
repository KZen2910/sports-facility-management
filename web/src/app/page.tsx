import type { Metadata } from "next";
import { Dumbbell, Goal, Volleyball } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/lib/site";

// Trang chủ tạm cho bước khởi tạo. Ô tìm sân và cụm sân nổi bật làm ở bước 4 (venue-browse).
export const metadata: Metadata = {
  title: { absolute: `${siteConfig.name} – Đặt sân bóng đá mini, pickleball, cầu lông online` },
  description: siteConfig.description,
};

const sports = [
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

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:py-16">
      <section aria-labelledby="hero-title" className="flex flex-col gap-3">
        <h1 id="hero-title" className="text-2xl font-bold tracking-tight text-balance sm:text-4xl">
          Đặt sân thể thao online, xem giờ trống ngay
        </h1>
        <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
          {siteConfig.description}
        </p>
        <p className="text-sm text-muted-foreground">
          Chức năng tìm và đặt sân đang được xây dựng.
        </p>
      </section>

      <section aria-labelledby="sports-title" className="flex flex-col gap-4">
        <h2 id="sports-title" className="text-lg font-semibold sm:text-xl">
          Các môn có thể đặt
        </h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {sports.map(({ name, description, icon: Icon }) => (
            <li key={name}>
              <Card className="h-full">
                <CardHeader>
                  <Icon className="size-6 text-primary" aria-hidden="true" />
                  <CardTitle>
                    <h3>{name}</h3>
                  </CardTitle>
                  <CardDescription>{description}</CardDescription>
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
