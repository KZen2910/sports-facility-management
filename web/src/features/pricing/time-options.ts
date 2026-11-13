import { minutesToHhmm } from "@/lib/format";
import { hhmmToMinutes } from "@/lib/validation/pricing";

// Lựa chọn của ô giờ trong dialog sửa ngày (design 4): mốc 30 phút trong giờ mở cửa, cộng giá trị
// hiện tại nếu nó nằm ngoài (khung cũ "Ngoài giờ mở cửa", BR-10) để ô chọn không bị trống.

const STEP = 30;

function slots(from: number, to: number, current: string | undefined): string[] {
  const list: string[] = [];
  for (let m = from; m <= to; m += STEP) list.push(minutesToHhmm(m));
  if (current && !list.includes(current)) {
    list.push(current);
    list.sort((a, b) => hhmmToMinutes(a) - hhmmToMinutes(b));
  }
  return list;
}

/** Giờ bắt đầu: giờ mở cửa → giờ đóng cửa − 30 phút. */
export const startTimeOptions = (openTime: string, closeTime: string, current?: string) =>
  slots(hhmmToMinutes(openTime), hhmmToMinutes(closeTime) - STEP, current);

/** Giờ kết thúc: giờ mở cửa + 30 phút → giờ đóng cửa (có thể là 24:00). */
export const endTimeOptions = (openTime: string, closeTime: string, current?: string) =>
  slots(hhmmToMinutes(openTime) + STEP, hhmmToMinutes(closeTime), current);
