import { PAGE_SPACING } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Skeleton khi trang /account đang hỏi API: 2 thẻ form (Thông tin cá nhân, Đổi mật khẩu). loading.tsx chỉ bọc page (và các trang con), không bọc
// layout cùng thư mục: AreaGate trong account/layout.tsx chạy xong trước khi trả HTML, nên chưa đăng
// nhập vẫn nhận 307 về /login.
// CẢNH BÁO: không đặt loading.tsx ở gốc app/. Khi đó layout khu vực (account, staff...) nằm trong
// Suspense, HTML bắt đầu gửi trước khi redirect() chạy nên server trả 200 rồi mới chuyển trang ở
// trình duyệt thay vì 307 (xem commit 499e945).
export default function Loading() {
  return (
    <div
      role="status"
      className={`mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 ${PAGE_SPACING}`}
    >
      <span className="sr-only">Đang tải hồ sơ</span>
      <Skeleton className="h-8 w-24" />
      {[2, 3].map((fields) => (
        <Card key={fields}>
          <CardHeader>
            <Skeleton className="h-5 w-40" />
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {Array.from({ length: fields }, (_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-11 w-full lg:h-9" />
              </div>
            ))}
            <Skeleton className="h-11 w-24 lg:h-9" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
