import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";

export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: `Không có route ${req.method} ${req.path}` },
  });
};

// Middleware xử lý lỗi tập trung: phải có đủ 4 tham số để Express nhận ra.
export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // Lỗi không lường trước: ghi log ở server, không lộ chi tiết ra client.
  console.error(err);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Lỗi hệ thống, vui lòng thử lại sau" },
  });
};
