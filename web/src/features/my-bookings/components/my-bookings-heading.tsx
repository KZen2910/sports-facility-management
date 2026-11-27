import type { RefObject } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";

/** Đầu trang /account/bookings: breadcrumb "Tài khoản › Đơn của tôi" và h1 (đợt 4, mục 4.2). */
export function MyBookingsHeading({
  headingRef,
}: {
  headingRef?: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Breadcrumbs items={[{ label: "Tài khoản", href: "/account" }, { label: "Đơn của tôi" }]} />
      <h1 ref={headingRef} tabIndex={-1} className="type-h1-sm focus-visible:outline-none">
        Đơn của tôi
      </h1>
    </div>
  );
}
