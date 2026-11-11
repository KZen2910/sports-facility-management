import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { badRequest } from "../lib/errors";

export type ValidationSource = "body" | "query" | "params";

// Chỉ giữ giá trị đơn giản (chuỗi, số, boolean) từ `params` của issue custom
const toPlainParams = (params: unknown): Record<string, string | number | boolean> => {
  if (typeof params !== "object" || params === null) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      out[key] = value;
    }
  }
  return out;
};

// Kiểm tra req.body / req.query / req.params theo schema Zod.
// Chỉ giữ lại các trường có trong schema (Zod bỏ trường lạ), nên client
// không thể gửi kèm totalPrice, status, userId... để sửa dữ liệu (chống mass assignment).
//
// - "body" (mặc định): kết quả gán lại vào req.body.
// - "query" / "params": Express 5 không cho gán req.query, nên kết quả (đã ép kiểu, có giá trị
//   mặc định) nằm ở req.validated.query / req.validated.params; controller đọc từ đó.
export const validate =
  (schema: ZodType, source: ValidationSource = "body") =>
  (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      // Issue "custom" có `params` (schema tự thêm, ví dụ `today` của lưới giờ) được trải vào
      // phần tử details; field / message luôn ghi sau nên không bị params ghi đè.
      const details = result.error.issues.map((issue) => ({
        ...(issue.code === "custom" ? toPlainParams(issue.params) : {}),
        field: issue.path.join("."),
        message: issue.message,
      }));
      return next(badRequest("Dữ liệu không hợp lệ", details));
    }
    if (source === "body") req.body = result.data;
    else req.validated = { ...req.validated, [source]: result.data };
    next();
  };
