import type { RequestHandler, Response } from "express";

// Header Cache-Control dùng chung cho route công khai (design venue-browse 2, Q-QA-11; design
// booking 2.4, 2.5). Response 200 đặt header ngay trước res.json (sendJson); response lỗi giữ
// "no-store" do middleware noStore đặt ở đầu router / route.

export const PUBLIC_CACHE = "public, max-age=60";
export const NO_STORE = "no-store";

export const sendJson = (res: Response, body: unknown, cache: string) => {
  res.set("Cache-Control", cache);
  res.json(body);
};

// Mọi response (kể cả 400 từ validate, 404 / 422 / 500 qua errorHandler) mặc định không được
// cache; chỉ response 200 mới được controller ghi đè bằng sendJson.
export const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", NO_STORE);
  next();
};
