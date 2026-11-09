// Vitest không chạy với điều kiện "react-server" nên gói server-only sẽ ném lỗi khi import.
// vitest.config.ts trỏ "server-only" về file rỗng này để test được hàm thuần trong lib/auth.ts,
// lib/internal-api.ts. Next vẫn dùng gói thật khi build (chặn import từ Client Component).
export {};
