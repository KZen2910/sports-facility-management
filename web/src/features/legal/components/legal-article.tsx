import type { ReactNode } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { PUBLIC_CONTAINER_CLASS } from "@/components/layout/site-width";
import { formatDateString } from "@/lib/format";
import { LEGAL_PAGE_LIST, LEGAL_UPDATED_AT, type LegalPage } from "../pages";

// Khung chung của 3 trang pháp lý: một h1, `article`, mục lục, khối "dự án demo" và link sang hai
// trang còn lại. Server Component thuần (không JS phía trình duyệt). Mobile 375px trước: một cột,
// chữ 16px; màn hình lớn giới hạn bề ngang dòng (~70 ký tự) cho dễ đọc, canh trái theo khung trang.

export type LegalSection = { id: string; title: string; content: ReactNode };

export function LegalArticle({
  page,
  sections,
}: {
  page: LegalPage;
  sections: readonly LegalSection[];
}) {
  const others = LEGAL_PAGE_LIST.filter((p) => p.href !== page.href);
  return (
    // Khung công khai 1280px để chữ thẳng hàng logo; bài viết giữ max-w-3xl (~70 ký tự mỗi dòng)
    <div className={PUBLIC_CONTAINER_CLASS}>
      <article
        aria-labelledby="legal-title"
        className="flex max-w-3xl flex-col gap-6 py-6 lg:py-10"
      >
        <header className="flex flex-col gap-2">
          <h1 id="legal-title" className="text-2xl leading-8 font-bold tracking-tight lg:text-3xl">
            {page.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            Cập nhật ngày{" "}
            <time dateTime={LEGAL_UPDATED_AT}>{formatDateString(LEGAL_UPDATED_AT)}</time>
          </p>
        </header>

        <aside
          aria-label="Lưu ý về dự án demo"
          className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
        >
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p>
            Đây là <strong>dự án portfolio / bản demo</strong> để minh hoạ kỹ năng lập trình, không
            phải dịch vụ của một doanh nghiệp hay cụm sân có thật và không đại diện cho tổ chức nào.
            Tên cụm sân, giá và đơn đặt trên trang là dữ liệu mẫu. Không nhập thông tin cá nhân
            thật.
          </p>
        </aside>

        <nav aria-label="Mục lục" className="rounded-lg border p-4">
          <h2 className="text-base font-semibold">Nội dung</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            {sections.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="inline-block py-1 text-primary underline-offset-4 hover:underline"
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {sections.map((s, i) => (
          <section
            key={s.id}
            id={s.id}
            aria-labelledby={`${s.id}-title`}
            className="flex scroll-mt-20 flex-col gap-3 text-base leading-7 [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5"
          >
            <h2 id={`${s.id}-title`} className="text-xl leading-7 font-semibold">
              {i + 1}. {s.title}
            </h2>
            {s.content}
          </section>
        ))}

        <footer className="border-t pt-4 text-sm">
          <p className="text-muted-foreground">Xem thêm:</p>
          <ul className="mt-1 flex flex-col gap-1 sm:flex-row sm:gap-4">
            {others.map((p) => (
              <li key={p.href}>
                <Link
                  href={p.href}
                  className="inline-block py-1 font-medium text-primary underline-offset-4 hover:underline"
                >
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
        </footer>
      </article>
    </div>
  );
}
