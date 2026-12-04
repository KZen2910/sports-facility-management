import type { Request, Response } from "express";
import { serverBusy, venueNotFound } from "../../lib/errors";
import { publicHub } from "../../lib/realtime/public-hub";
import { openSse, scheduleOpenFlush } from "../../lib/realtime/sse";
import { type SlugParam, streamTabSchema } from "./browse.schema";
import { findActiveVenueId } from "./browse.service";
import { slotsKey } from "./slots.rateLimit";

// GET /api/venues/:slug/availability/stream – luồng SSE CÔNG KHAI của một cụm (design realtime-slots
// 2.1, ADR-0017). Không đọc cookie, không requireAuth, không gửi bù (không Last-Event-ID); query
// duy nhất được đọc là `tab` (dedupe theo tab, xem public-hub.ts). Chỉ báo "ngày D / cấu hình của
// cụm đã đổi"; web tải lại API lưới. Dữ liệu cá nhân không bao giờ đi qua luồng này (xem
// slots.events.ts).

export const slotsStream = async (req: Request, res: Response): Promise<void> => {
  const { slug } = req.validated?.params as SlugParam;
  // IPv6 gom /48 như limiter (cùng một khoá cho trần IP của hub và bộ đếm request)
  const ipKey = slotsKey(req);
  // `tab` sai định dạng / lặp / thiếu → undefined: hành vi cũ (tính chỗ, không đá luồng nào)
  const parsedTab = streamTabSchema.safeParse(req.query.tab);
  const tab = parsedTab.success ? parsedTab.data : undefined;
  // Từ chối rẻ, TRƯỚC khi tốn một câu truy vấn DB
  if (!publicHub.canAdmit(ipKey, tab)) throw serverBusy();

  // Đúng 1 câu đọc: cụm còn hoạt động. Kênh khoá theo id cụm (slug có thể bị sửa).
  const venueId = await findActiveVenueId(slug);
  if (venueId === null) throw venueNotFound();
  // Client ngắt trong lúc chờ DB: không thêm vào hub (không rò luồng)
  if (res.destroyed || req.destroyed) return;
  // Kiểm lần hai rồi `add` KHÔNG có await ở giữa: nhiều request song song không vượt trần
  if (!publicHub.canAdmit(ipKey, tab)) throw serverBusy();

  openSse(req, res);
  const client = publicHub.add(res, { topic: venueId, ipKey, tab });
  // Gỡ client + xoá timer khi trình duyệt đóng / mất kết nối
  res.on("close", () => publicHub.remove(client));
  publicHub.sendTo(client, { event: "ready" });
  // Comment ": open" tách rời để rewrite của Vercel đẩy phần mở đầu đi (lib/realtime/sse.ts)
  scheduleOpenFlush(res);
};
