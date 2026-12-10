// Hằng số của trợ lý AI (design ai-assistant 3.2 - 3.4, ADR-0023). Đổi lựa chọn [Qn] ở đây.
// Model, giá token, timeout KHÔNG đưa ra biến môi trường: giá token gắn với model. Đổi model thì phải
// đổi cả bảng giá dưới đây và chạy lại eval thật (npm run eval:ai).

export const AI_MODEL = "claude-haiku-5-5"; // đúng chuỗi, không thêm hậu tố ngày
export const AI_MAX_TOKENS = 3000; // đủ chỗ cho thinking lẫn câu trả lời ≤ 800 ký tự
export const AI_EFFORT = "low";

// Thời gian
export const AI_TURN_TIMEOUT_MS = 15_000; // hạn cho CẢ lượt, không phải mỗi lần gọi
export const AI_MAX_RETRIES = 0; // client SDK không tự thử lại; lỗi là 503 UPSTREAM

// Vòng lặp tool
export const AI_MAX_TOOL_CALLS = 5; // tổng số lần chạy tool trong một lượt
export const AI_MAX_MODEL_CALLS = 6; // tổng số lần gọi mô hình trong một lượt
export const AI_TOOL_LIMIT_MESSAGE =
  "Đã hết số lần tra cứu cho câu này, hãy trả lời bằng dữ liệu đã có";

// Tin nhắn gửi lên /ask
export const AI_MAX_MESSAGES = 10;
export const AI_MAX_QUESTION = 200; // [Q9] tin user
export const AI_MAX_ASSISTANT_TEXT = 1000; // tin assistant (câu trả lời AI tối đa 800)
export const AI_MAX_REPLY = 800;
export const AI_MAX_LINKS = 2;

// Lượt theo ngày VN [Q2], bộ đếm phút
export const AI_DAILY_TURNS_CUSTOMER = 30;
export const AI_DAILY_TURNS_GUEST = 10;
export const AI_PER_MINUTE = 5;
export const AI_MINUTE_WINDOW_MS = 60_000;

// Đề xuất (thẻ xác nhận)
export const PROPOSAL_TTL_MS = 10 * 60_000;
export const PROPOSALS_PER_USER = 5;
export const PROPOSALS_MAX_TOTAL = 10_000;
export const PROPOSAL_SWEEP_MS = 60_000;

// Phần ngân sách ngày vãng lai được dùng tối đa (%): nhiều IP đốt hết phần này thì chỉ vãng lai bị tắt
// (503 BUDGET), khách đăng nhập vẫn dùng tới khi hết TỔNG ngân sách (review bảo mật M-1). Số nguyên
// phần trăm để tính ngân sách không dính sai số Float (tiền là micro-USD nguyên).
export const AI_GUEST_BUDGET_SHARE_PERCENT = 40;

// Giá token, micro-USD cho mỗi 1 triệu token (số nguyên, không dùng Float)
export const AI_PRICE_MICRO_USD_PER_MTOK = {
  input: 100_000, // $0,10
  output: 500_000, // $0,50
  cacheRead: 10_000, // 0,1 x input
  cacheWrite: 125_000, // 1,25 x input (bộ nhớ đệm 5 phút)
} as const;

// Tool: giới hạn kết quả
export const SEARCH_MAX_COURTS = 5;
export const SEARCH_MAX_VENUES_CHECKED = 3;
export const SEARCH_NEAREST = 3;
export const SEARCH_DEFAULT_MINUTES = 60;
export const FREE_WINDOWS_PER_COURT = 8;
export const FREE_WINDOWS_MAX_COURTS = 10;
export const MY_BOOKINGS_MAX = 10;
export const SPORTS_CACHE_MS = 5 * 60_000;
