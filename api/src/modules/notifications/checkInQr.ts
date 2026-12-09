import { randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { logger } from "../../lib/logger";
import { checkInCodeFor } from "../check-in-codes/checkInCode.service";
import type { MailAttachment } from "./mailer";
import type { EmailData, QrEntry } from "./templates/types";

// Ảnh QR check-in trong email xác nhận (ADR-0015, design ui-polish wave6 1.3). Chạy NỀN trong hàng
// đợi email, SAU commit (ADR-0014), không đụng transaction. Lỗi tạo ảnh → trả rỗng: thư vẫn gửi,
// chỉ không có QR. KHÔNG log mã / chữ ký (chỉ tên lỗi).

// Chuỗi định kỳ tối đa 12 buổi; chặn cứng để thư không phình nếu dữ liệu bất thường
export const MAX_QR_PER_EMAIL = 12;
const QR_PIXELS = 240;

export type QrPart = { entries: QrEntry[]; attachments: MailAttachment[] };

type Target = { bookingId: number; endAt: Date };

// Đơn cần mã: hai email xác nhận (đặt một lần; từng buổi của chuỗi, đã sắp theo startAt) và email đổi lịch
const targetsOf = (data: EmailData): Target[] => {
  if (data.kind === "BOOKING_CONFIRMED") {
    return [{ bookingId: data.booking.id, endAt: data.booking.endAt }];
  }
  // Đổi lịch: mã MỚI theo endAt mới (mã trong email xác nhận hết hạn theo endAt cũ – Q15, TL-5)
  if (data.kind === "BOOKING_RESCHEDULED") {
    return [{ bookingId: data.booking.id, endAt: data.booking.endAt }];
  }
  if (data.kind === "SERIES_CONFIRMED") {
    return [...data.sessions]
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id - b.id)
      .map((s) => ({ bookingId: s.id, endAt: s.endAt }));
  }
  return [];
};

export type QrPng = (text: string) => Promise<Buffer>;
const defaultPng: QrPng = (text) =>
  QRCode.toBuffer(text, { type: "png", errorCorrectionLevel: "M", width: QR_PIXELS, margin: 2 });

export const buildQrPart = async (
  data: EmailData,
  now: Date = new Date(),
  toPng: QrPng = defaultPng,
): Promise<QrPart> => {
  try {
    const targets = targetsOf(data)
      .filter((t) => t.endAt.getTime() > now.getTime())
      .slice(0, MAX_QR_PER_EMAIL);
    const part: QrPart = { entries: [], attachments: [] };
    for (const t of targets) {
      const code = checkInCodeFor(t.bookingId, t.endAt);
      const content = await toPng(code);
      const cid = `qr-${t.bookingId}-${randomUUID()}@sfc`;
      part.entries.push({ bookingId: t.bookingId, cid, code });
      part.attachments.push({
        filename: `check-in-${t.bookingId}.png`,
        content,
        cid,
        contentType: "image/png",
      });
    }
    return part;
  } catch (err) {
    // Chỉ tên lỗi, không message (có thể chứa dữ liệu đầu vào)
    logger.warn(`[email] qr result=failed error=${err instanceof Error ? err.name : "unknown"}`);
    return { entries: [], attachments: [] };
  }
};
