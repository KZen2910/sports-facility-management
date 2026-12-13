"use client";

import type { ReactNode } from "react";
import { useMe } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";
import { PAGE_SPACING } from "@/components/layout/page-header";
import { AccountTabs } from "./account-tabs";
import { ProfileHeader } from "./profile-header";

// Khung dùng chung của /account (account-tabs 4.2): đầu trang hồ sơ + thanh tab + nội dung tab.
// `initialUser` do server layout truyền (đã có sẵn từ AreaGate) để lần vẽ đầu không nhấp nháy; sau đó
// useMe() là nguồn thật, đổi ngay khi tải ảnh / lưu hồ sơ (setQueryData ["me"]).

export function AccountShell({
  initialUser,
  children,
}: {
  initialUser: CurrentUser;
  children: ReactNode;
}) {
  const me = useMe();
  const user = me.data ?? initialUser;
  return (
    <div className={`mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <ProfileHeader user={user} />
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <AccountTabs role={user.role} />
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}
