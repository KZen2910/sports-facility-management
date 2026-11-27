import Link from "next/link";
import { LEGAL_PAGE_LIST } from "@/features/legal/pages";

/**
 * Link chính sách ở cuối menu quản trị (wave2 điểm 9): khu /admin không hiện chân trang của khách
 * nhưng ba trang pháp lý vẫn bấm tới được (cả menu trái ≥ 1024px lẫn ngăn kéo dưới 1024px).
 */
export function AdminPolicyLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Chính sách" className="border-t pt-4">
      <ul className="flex flex-col gap-0.5">
        {LEGAL_PAGE_LIST.map((page) => (
          <li key={page.href}>
            <Link
              href={page.href}
              onClick={onNavigate}
              className="flex min-h-11 items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {page.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
