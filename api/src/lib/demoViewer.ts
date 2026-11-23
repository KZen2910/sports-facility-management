// Người xem là tài khoản demo chỉ đọc (DEMO_READONLY_EMAILS, my-account M1) hay không, và id các tài
// khoản seed (admin-bookings, review bảo mật C-1 / TB-1). Bản demo công khai dùng chung mật khẩu
// demo nên ai cũng đăng nhập được Quản lý / Nhân viên demo; khách thật đăng ký trên bản demo không
// được để lộ email, số điện thoại, hay bị người lạ huỷ đơn.
//
// File này THUẦN (không đọc env / DB) vì view và schema import nó – test parity của web nạp thẳng
// schema API. Hàm đọc DB: loadDemoViewer (lib/loadDemoViewer.ts).

export type DemoViewer = {
  isDemo: boolean;
  seedUserIds: ReadonlySet<number>;
};

export const NOT_DEMO: DemoViewer = { isDemo: false, seedUserIds: new Set() };

// Che liên hệ của khách `userId` với người xem này không: chỉ khi người xem là demo VÀ khách không
// phải tài khoản seed.
export const hidesContactOf = (viewer: DemoViewer, userId: number): boolean =>
  viewer.isDemo && !viewer.seedUserIds.has(userId);
