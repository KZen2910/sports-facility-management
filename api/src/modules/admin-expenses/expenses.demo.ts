import { type DemoViewer, hidesContactOf } from "../../lib/demoViewer";

// Che dữ liệu tự do của khoản chi với tài khoản demo (review T-1, BR-16). Bản demo công khai dùng chung
// mật khẩu Quản lý demo nên ai cũng xem được trang Chi phí; ghi chú và tên người sửa do người dùng thật
// (không phải tài khoản seed) nhập có thể là thông tin riêng. Cùng định nghĩa "tài khoản seed" với che
// liên hệ khách (hidesContactOf). Người xem không phải demo: không đổi gì.

export const DEMO_AUTHOR_NAME = "Quản lý";

// Tên hiển thị của người tạo / sửa
export const authorNameFor = (viewer: DemoViewer, userId: number, name: string): string =>
  hidesContactOf(viewer, userId) ? DEMO_AUTHOR_NAME : name;

// Ghi chú của khoản do tài khoản ngoài seed tạo HOẶC sửa lần cuối → chuỗi rỗng (giữ kiểu string | null)
export const noteFor = (
  viewer: DemoViewer,
  createdById: number,
  updatedById: number,
  note: string | null,
): string | null =>
  note !== null && (hidesContactOf(viewer, createdById) || hidesContactOf(viewer, updatedById))
    ? ""
    : note;
