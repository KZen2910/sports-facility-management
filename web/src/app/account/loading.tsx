import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Skeleton khi trang /account đang hỏi API. loading.tsx chỉ bọc page (và các trang con), không bọc
// layout cùng thư mục: AreaGate trong account/layout.tsx chạy xong trước khi trả HTML, nên chưa đăng
// nhập vẫn nhận 307 về /login.
// CẢNH BÁO: không đặt loading.tsx ở gốc app/. Khi đó layout khu vực (account, staff...) nằm trong
// Suspense, HTML bắt đầu gửi trước khi redirect() chạy nên server trả 200 rồi mới chuyển trang ở
// trình duyệt thay vì 307 (xem commit 499e945).
export default function Loading() {
  return (
    <div role="status" className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8">
      <span className="sr-only">Đang tải hồ sơ</span>
      <Skeleton className="h-8 w-24" />
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="contents">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="-mt-2 h-5 w-48 max-w-full sm:mt-0" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
