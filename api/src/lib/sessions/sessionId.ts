// Hằng thuần của phiên đăng nhập, KHÔNG import prisma / env / hub để schema (và web, test parity) nạp được
// mà không cần biến môi trường. `public_id` / `sid`: 16 byte ngẫu nhiên → 22 ký tự base64url.
export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
