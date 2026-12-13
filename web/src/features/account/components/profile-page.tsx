import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CurrentUser } from "@/features/auth/types";
import { ProfileForm } from "./profile-form";
import { AvatarField, CoverField } from "./profile-images";

// Tab "Thông tin cá nhân" (account-tabs 4.1): h1, thẻ ảnh (đại diện cho mọi vai trò, bìa cho Quản lý /
// Nhân viên) và thẻ thông tin. Không hiện vai trò (BR-03).

export function ProfilePage({ user }: { user: CurrentUser }) {
  return (
    <>
      <PageHeader season title="Thông tin cá nhân" />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Ảnh hồ sơ</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-8">
          <AvatarField user={user} />
          {user.role !== "CUSTOMER" && <CoverField user={user} />}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Thông tin</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileForm user={user} />
        </CardContent>
      </Card>
    </>
  );
}
