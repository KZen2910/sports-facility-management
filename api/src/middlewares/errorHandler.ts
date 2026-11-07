import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";

export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: `Không có route ${req.method} ${req.path}` },
  });
};

// Lỗi do express.json (body-parser) ném ra có thêm thuộc tính `type`, ví dụ
// "entity.parse.failed" (JSON hỏng) hay "entity.too.large" (vượt giới hạn 100kb).
const bodyParserErrorType = (err: unknown): string | undefined => {
  if (typeof err !== "object" || err === null || !("type" in err)) return undefined;
  return typeof err.type === "string" ? err.type : undefined;
};

// Middleware xử lý lỗi tập trung: phải có đủ 4 tham số để Express nhận ra.
export const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // Lỗi đọc body: là lỗi của client, không phải 500. Không log body (có thể chứa mật khẩu).
  const bodyError = bodyParserErrorType(err);
  if (bodyError === "entity.parse.failed") {
    return res.status(400).json({
      error: { code: "BAD_REQUEST", message: "Dữ liệu gửi lên không đúng định dạng JSON" },
    });
  }
  if (bodyError === "entity.too.large") {
    return res.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Dữ liệu gửi lên quá lớn" },
    });
  }

  // Lỗi không lường trước: ghi log ở server, không lộ chi tiết ra client.
  console.error(err);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Lỗi hệ thống, vui lòng thử lại sau" },
  });
};
