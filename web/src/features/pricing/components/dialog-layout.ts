// Dialog của trang bảng giá: toàn màn hình trên điện thoại (< 640px, design 4, TC-146), hộp giữa
// màn hình từ 640px. Nội dung xếp cột: tiêu đề – vùng cuộn – nút ở đáy luôn thấy.

const BASE =
  "top-0 left-0 flex h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col rounded-none sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl";

/** Dialog rộng (sửa ngày: nhiều cột trên một dòng). */
export const FULLSCREEN_DIALOG = `${BASE} sm:max-w-2xl`;

/** Dialog hẹp (sao chép). */
export const FULLSCREEN_DIALOG_NARROW = `${BASE} sm:max-w-md`;
