"use client";

import type { ComponentPropsWithoutRef } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { siteWidthClass } from "./site-width";

type Props = ComponentPropsWithoutRef<"div"> & { as?: "div" | "nav" };

/**
 * Khung giới hạn bề ngang cho header / footer: tới 1280px ở trang công khai, tới 1920px ở khu riêng.
 * Đọc pathname vì header nằm ở layout gốc, layout khu riêng không truyền prop lên được. usePathname
 * có giá trị ngay khi render trên server nên HTML server và client giống nhau (không lệch hydrate).
 * Nội dung bên trong (logo, UserNav) vẫn là Server Component truyền qua children.
 */
export function SiteWidthFrame({ as: Tag = "div", className, ...props }: Props) {
  const pathname = usePathname();
  return <Tag className={cn(siteWidthClass(pathname), className)} {...props} />;
}
