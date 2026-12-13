import type { Request } from "express";
import { clientIp } from "../../middlewares/rateLimit";
import { truncateIp } from "./ip";
import type { SessionMeta } from "./sessions";
import { parseUserAgent } from "./userAgent";

// Nhãn thiết bị của request đăng nhập / đăng ký (design 9.4.2). Chỉ giữ nhãn trình duyệt, hệ điều hành
// và IP RÚT GỌN; UA và IP đầy đủ không được lưu hay log.
export const sessionMetaOf = (req: Request): SessionMeta => {
  const { browser, os } = parseUserAgent(req.get("user-agent"));
  return { browser, os, ipPrefix: truncateIp(clientIp(req)) };
};
