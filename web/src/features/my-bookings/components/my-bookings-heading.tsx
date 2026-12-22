import { PageHeader } from "@/components/layout/page-header";
import type { RefObject } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";

/** Đầu trang /account/bookings: breadcrumb "Tài khoản › Đơn của tôi" và h1 (đợt 4, mục 4.2). */
export function MyBookingsHeading({
  headingRef,
}: {
  headingRef?: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <PageHeader
      headingRef={headingRef}
      season
      frame="head-bookings"
      title="Đơn của tôi"
      breadcrumbs={
        <Breadcrumbs
          items={[{ label: "Tài khoản", href: "/account/profile" }, { label: "Đơn của tôi" }]}
        />
      }
    />
  );
}
