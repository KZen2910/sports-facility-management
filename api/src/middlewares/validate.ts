import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { badRequest } from "../lib/errors";

// Kiểm tra req.body theo schema Zod.
// Chỉ giữ lại các trường có trong schema (Zod bỏ trường lạ), nên client
// không thể gửi kèm totalPrice, status, userId... để sửa dữ liệu (chống mass assignment).
export const validate =
  (schema: ZodType) => (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
      return next(badRequest("Dữ liệu không hợp lệ", details));
    }
    req.body = result.data;
    next();
  };
