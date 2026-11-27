import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CurrentUser } from "@/features/auth/types";
import { TOUCH_MIN } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { ChangePasswordForm } from "./change-password-form";
import { ProfileForm } from "./profile-form";

// /account (design my-account 4.2): mọi vai trò [Q14]. h1 "Hồ sơ", thẻ "Thông tin cá nhân" và thẻ
// "Đổi mật khẩu". Chỉ khách hàng có link "Đơn của tôi".

export function ProfilePage({ user }: { user: CurrentUser }) {
  return (
    <div className={`mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <PageHeader
        title="Hồ sơ"
        actions={
          user.role === "CUSTOMER" && (
            <Link
              href="/account/bookings"
              className={cn(
                "inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline",
                TOUCH_MIN,
              )}
            >
              Đơn của tôi
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Thông tin cá nhân</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileForm user={user} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Đổi mật khẩu</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}
