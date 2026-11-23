// Che liên hệ của khách khi người xem là tài khoản demo (admin-bookings C-1). Chuỗi đã che chỉ để
// hiển thị: response kèm `contactMasked: true` để web không tạo link mailto: / tel: từ nó.

// "nguyen.an@gmail.com" → "n***@gmail.com". Giữ tên miền (không định danh được người), chỉ lộ ký tự
// đầu. Không có "@" (dữ liệu lạ) → "***".
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
};

// "0901234512" → "09******12": giữ 2 số đầu (đầu số nhà mạng) và 2 số cuối, che phần giữa theo đúng
// độ dài. Ngắn hơn 6 ký tự → che hết. null (khách chưa có số) giữ null.
export const maskPhone = (phone: string | null): string | null => {
  if (phone === null) return null;
  if (phone.length < 6) return "*".repeat(phone.length);
  return `${phone.slice(0, 2)}${"*".repeat(phone.length - 4)}${phone.slice(-2)}`;
};
