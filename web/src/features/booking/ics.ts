// Tạo file lịch .ics (RFC 5545) ở trình duyệt cho trang đặt thành công (ui-polish đợt 3, mục 7).
// Toàn bộ là hàm thuần: không đọc đồng hồ, không gọi mạng (giờ hiện tại truyền vào `now`).
// Giờ ghi dạng UTC có hậu tố Z nên không cần khối VTIMEZONE; ứng dụng lịch tự đổi sang giờ máy.
// Đơn định kỳ: một VEVENT cho mỗi buổi chưa huỷ (không dùng RRULE vì từng buổi có thể bị huỷ lẻ,
// RRULE không diễn tả được ngoại lệ nếu không thêm EXDATE, và mỗi buổi đã có id riêng làm UID).

export type IcsEvent = {
  /** Mã ổn định để nhập lại cùng file không tạo trùng sự kiện, ví dụ "booking-000123@…". */
  uid: string;
  /** ISO UTC. */
  startAt: string;
  endAt: string;
  summary: string;
  location?: string;
  description?: string;
};

export const ICS_UID_DOMAIN = "sports-facility.local";
const PROD_ID = "-//Sports Facility//Dat San//VI";
const CRLF = "\r\n";
const MAX_LINE_OCTETS = 75;

/** Escape giá trị TEXT: `\` thành `\\`, `;` thành `\;`, `,` thành `\,`, xuống dòng thành `\n` (RFC 5545 3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** ISO sang "20261202T110000Z" (UTC). Sai định dạng thì ném lỗi (dữ liệu từ API luôn đúng). */
export function formatIcsUtc(iso: string): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) throw new RangeError(`Thời điểm không hợp lệ: ${iso}`);
  return new Date(time)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

const encoder = new TextEncoder();

/**
 * Gập dòng: mỗi dòng tối đa 75 byte (octet), phần nối tiếp bắt đầu bằng một khoảng trắng và tính
 * cả khoảng trắng đó. Cắt theo ký tự đầy đủ, không bao giờ chẻ đôi một ký tự UTF-8 (tiếng Việt).
 */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;
  const parts: string[] = [];
  let current = "";
  let used = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // Dòng đầu: 75 byte; dòng tiếp: 1 byte khoảng trắng + 74 byte nội dung
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (used + size > limit) {
      parts.push(current);
      current = "";
      used = 0;
    }
    current += char;
    used += size;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

function eventLines(event: IcsEvent, stamp: string): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsUtc(event.startAt)}`,
    `DTEND:${formatIcsUtc(event.endAt)}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
    "END:VEVENT",
  ];
}

/** Nội dung file .ics (xuống dòng CRLF, có CRLF cuối file). `now` chỉ dùng cho DTSTAMP. */
export function buildIcs(events: readonly IcsEvent[], now: Date): string {
  const stamp = formatIcsUtc(now.toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PROD_ID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...events.flatMap((event) => eventLines(event, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** Link Google Maps tìm theo địa chỉ cụm sân. */
export function mapsSearchUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** Tải một chuỗi về máy bằng Blob, không gọi máy chủ. Chỉ chạy ở trình duyệt. */
export function downloadTextFile(filename: string, content: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Để trình duyệt kịp bắt đầu tải rồi mới thu hồi
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
