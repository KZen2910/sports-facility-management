import type { Request, Response } from "express";
import { serverBusy, venueNotFound } from "../../lib/errors";
import { publicHub } from "../../lib/realtime/public-hub";
import { openSse, scheduleOpenFlush } from "../../lib/realtime/sse";
import { prisma } from "../../lib/prisma";
import { clientKey } from "../../middlewares/rateLimit";
import type { SlugParam } from "./browse.schema";

// GET /api/venues/:slug/availability/stream – luồng SSE CÔNG KHAI của một cụm (design realtime-slots
// 2.1, ADR-0017). Không đọc cookie, không requireAuth, không gửi bù (không Last-Event-ID, không
// query). Chỉ báo "ngày D / cấu hình của cụm đã đổi"; web tải lại API lưới. Dữ liệu cá nhân không
// bao giờ đi qua luồng này (xem slots.events.ts).

export const slotsStream = async (req: Request, res: Response): Promise<void> => {
  const { slug } = req.validated?.params as SlugParam;
  const ipKey = clientKey(req);
  // Từ chối rẻ, TRƯỚC khi tốn một câu truy vấn DB
  if (!publicHub.canAdmit(ipKey)) throw serverBusy();

  // Đúng 1 câu đọc: cụm còn hoạt động. Kênh khoá theo id cụm (slug có thể bị sửa).
  const venue = await prisma.venue.findFirst({
    where: { slug, isActive: true },
    select: { id: true },
  });
  if (!venue) throw venueNotFound();
  // Client ngắt trong lúc chờ DB: không thêm vào hub (không rò luồng)
  if (res.destroyed || req.destroyed) return;
  // Kiểm lần hai rồi `add` KHÔNG có await ở giữa: nhiều request song song không vượt trần
  if (!publicHub.canAdmit(ipKey)) throw serverBusy();

  openSse(req, res);
  const client = publicHub.add(res, { topic: venue.id, ipKey });
  // Gỡ client + xoá timer khi trình duyệt đóng / mất kết nối
  res.on("close", () => publicHub.remove(client));
  publicHub.sendTo(client, { event: "ready" });
  // Comment ": open" tách rời để rewrite của Vercel đẩy phần mở đầu đi (lib/realtime/sse.ts)
  scheduleOpenFlush(res);
};
