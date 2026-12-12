import type { ErrorRequestHandler } from "express";

// Lỗi trả về TRƯỚC khi đọc hết body (403 khách, 415, 413, 429...): nếu đóng kết nối khi body còn dang
// dở thì client (nhất là `Connection: close`) nhận ECONNRESET và mất luôn phản hồi, hoặc treo tới khi
// hết giờ keep-alive. Rút nốt body bỏ đi (không đọc, không phân tích, không ghi đâu) trong tối đa
// DRAIN_MS rồi mới trả lỗi. Body vẫn không bao giờ được tới express.raw ở các đường lỗi này.
export const DRAIN_MS = 2_000;
export const drainThenFail: ErrorRequestHandler = (err, req, _res, next) => {
  // Chỉ rút body của request đã đăng nhập (401 không được giữ kết nối thêm 2 giây)
  if (!req.user || req.complete || req.destroyed) return next(err);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    req.off("end", finish);
    req.off("close", finish);
    req.off("error", finish);
    next(err);
  };
  const timer = setTimeout(finish, DRAIN_MS);
  req.once("end", finish);
  req.once("close", finish);
  req.once("error", finish);
  req.resume();
};
