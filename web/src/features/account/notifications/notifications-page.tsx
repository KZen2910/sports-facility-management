import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { NotificationPreferences } from "./notification-preferences";

// Tab "Thông báo" (account-tabs 9.7): chỉ Khách hàng.
export function NotificationsPage() {
  return (
    <>
      <PageHeader
        season
        title="Thông báo"
        description="Chọn email bạn muốn nhận. Thay đổi được lưu ngay."
      />
      <Card>
        <CardContent>
          <NotificationPreferences />
        </CardContent>
      </Card>
    </>
  );
}
