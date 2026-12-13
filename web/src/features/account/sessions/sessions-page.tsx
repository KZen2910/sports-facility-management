import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { SessionList } from "./session-list";

// Tab "Phiên đăng nhập" (account-tabs 9.7, US-07): mọi vai trò.
export function SessionsPage() {
  return (
    <>
      <PageHeader
        season
        title="Phiên đăng nhập"
        description="Các thiết bị đang đăng nhập vào tài khoản của bạn."
      />
      <Card>
        <CardContent>
          <SessionList />
        </CardContent>
      </Card>
    </>
  );
}
