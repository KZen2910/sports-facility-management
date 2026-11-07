import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAreaAccess } from "@/features/auth/server";

export const metadata: Metadata = { title: "Hồ sơ" };

const ROLE_LABEL = { CUSTOMER: "Khách hàng", STAFF: "Nhân viên", ADMIN: "Quản lý" } as const;

// Bản 1 của chức năng auth chỉ xem thông tin; đổi thông tin, mật khẩu làm ở chức năng hồ sơ.
export default async function AccountPage() {
  const { user } = await getAreaAccess("/account");
  const rows = [
    { label: "Họ tên", value: user.name },
    { label: "Email", value: user.email },
    { label: "Số điện thoại", value: user.phone ?? "Chưa có" },
    { label: "Vai trò", value: ROLE_LABEL[user.role] },
  ];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Hồ sơ</h1>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Thông tin tài khoản</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            {rows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="text-sm text-muted-foreground">{row.label}</dt>
                <dd className="-mt-3 font-medium break-words sm:mt-0">{row.value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
