// Chữ của 3 nhóm email (account-tabs 9.7); API chỉ trả khoá, tên và mô tả là chữ của web (BR-13).

export type EmailGroupKey = "bookingConfirmation" | "selfCancellation" | "venueChanges";

export const EMAIL_GROUP_COPY: Record<EmailGroupKey, { title: string; description: string }> = {
  bookingConfirmation: {
    title: "Xác nhận đặt sân",
    description: "Email gửi khi bạn đặt sân một lần hoặc đặt định kỳ thành công.",
  },
  selfCancellation: {
    title: "Xác nhận huỷ đơn",
    description: "Email gửi khi bạn tự huỷ một đơn hoặc cả chuỗi định kỳ.",
  },
  venueChanges: {
    title: "Thay đổi từ sân",
    description: "Email khi sân huỷ hoặc đổi giờ đơn của bạn.",
  },
};

export const REQUIRED_GROUP_NOTE = "Luôn gửi vì đây là thay đổi do sân thực hiện trên đơn của bạn";
