import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LEGAL_PAGE_LIST } from "@/features/legal/pages";
import { siteConfig } from "@/lib/site";
import { SiteWidthFrame } from "./site-width-frame";

export function SiteFooter() {
  return (
    <footer className="border-t bg-muted/40">
      <SiteWidthFrame className="flex flex-col gap-3 py-6 text-sm text-muted-foreground">
        <Link
          href="/"
          className="w-fit rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          <Logo />
        </Link>
        <nav aria-label="Chính sách">
          <ul className="flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
            {LEGAL_PAGE_LIST.map((page) => (
              <li key={page.href}>
                {/* Vùng bấm cao 44px trên điện thoại (min-h-11) */}
                <Link
                  href={page.href}
                  className="inline-flex min-h-11 items-center text-foreground underline-offset-4 hover:underline sm:min-h-0"
                >
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {siteConfig.name} · Dự án portfolio, dữ liệu mẫu
          </p>
          <p>Giờ hiển thị theo giờ Việt Nam (GMT+7)</p>
        </div>
      </SiteWidthFrame>
    </footer>
  );
}
