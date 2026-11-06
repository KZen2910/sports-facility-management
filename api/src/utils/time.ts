// Tiện ích thời gian dùng chung.
// Quy ước: DB lưu UTC; giờ mở cửa và bảng giá lưu theo giờ Việt Nam ("HH:mm").

const VN_OFFSET_MINUTES = 7 * 60; // Việt Nam không có giờ mùa hè, luôn UTC+7

// Hai khoảng [aStart, aEnd) và [bStart, bEnd) trùng nhau khi
// cái này bắt đầu trước khi cái kia kết thúc, và kết thúc sau khi cái kia bắt đầu.
// Chạm mép (18:00–19:00 và 19:00–20:00) KHÔNG tính là trùng.
export const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean =>
  aStart < bEnd && aEnd > bStart;

// Đổi thời điểm UTC sang thứ trong tuần và phút trong ngày theo giờ Việt Nam.
export const toVietnamParts = (date: Date): { dayOfWeek: number; minuteOfDay: number } => {
  const vn = new Date(date.getTime() + VN_OFFSET_MINUTES * 60_000);
  return {
    dayOfWeek: vn.getUTCDay(),
    minuteOfDay: vn.getUTCHours() * 60 + vn.getUTCMinutes(),
  };
};

// "17:30" → 1050
export const hhmmToMinutes = (hhmm: string): number => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) throw new Error(`Giờ không đúng định dạng HH:mm: ${hhmm}`);
  return Number(match[1]) * 60 + Number(match[2]);
};

export const diffMinutes = (start: Date, end: Date): number =>
  Math.round((end.getTime() - start.getTime()) / 60_000);
