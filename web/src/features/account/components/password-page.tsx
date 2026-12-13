import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ChangePasswordForm } from "./change-password-form";

// Tab "Đổi mật khẩu" (account-tabs 4.1): form cũ chuyển vào tab.
export function PasswordPage() {
  return (
    <>
      <PageHeader season title="Đổi mật khẩu" />
      <Card>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </>
  );
}
