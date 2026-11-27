import { describe, expect, it } from "vitest";
import {
  buildIcs,
  escapeIcsText,
  foldLine,
  formatIcsUtc,
  mapsSearchUrl,
  type IcsEvent,
} from "./ics";

const NOW = new Date("2026-11-28T03:04:05.678Z");

const EVENT: IcsEvent = {
  uid: "booking-000123@sports-facility.local",
  startAt: "2026-12-02T11:00:00.000Z",
  endAt: "2026-12-02T12:30:00.000Z",
  summary: "Đặt sân: Sân 1",
  location: "Sân 1, 12 Đường A, Quận 3",
};

const octets = (s: string) => new TextEncoder().encode(s).length;
const unfold = (parts: string[]) => parts.map((p, i) => (i === 0 ? p : p.slice(1))).join("");

describe("escapeIcsText", () => {
  it("escape dấu phẩy, chấm phẩy, gạch chéo ngược, xuống dòng", () => {
    expect(escapeIcsText("a,b;c\\d")).toBe("a\\,b\\;c\\\\d");
    expect(escapeIcsText("dòng 1\ndòng 2\r\ndòng 3\rdòng 4")).toBe(
      "dòng 1\\ndòng 2\\ndòng 3\\ndòng 4",
    );
  });
  it("gạch chéo ngược được escape trước, không bị escape đôi", () => {
    expect(escapeIcsText("\\,")).toBe("\\\\\\,");
  });
  it("chuỗi thường giữ nguyên, kể cả tiếng Việt", () => {
    expect(escapeIcsText("Sân bóng Hoà Bình")).toBe("Sân bóng Hoà Bình");
  });
});

describe("formatIcsUtc", () => {
  it("ISO thành YYYYMMDDTHHMMSSZ, bỏ mili giây", () => {
    expect(formatIcsUtc("2026-12-02T11:00:00.000Z")).toBe("20261202T110000Z");
    expect(formatIcsUtc("2026-11-28T03:04:05.678Z")).toBe("20261128T030405Z");
  });
  it("đổi offset sang UTC", () => {
    expect(formatIcsUtc("2026-12-02T18:00:00+07:00")).toBe("20261202T110000Z");
  });
  it("sai định dạng thì ném lỗi", () => {
    expect(() => formatIcsUtc("không phải ngày")).toThrow(RangeError);
  });
});

describe("foldLine", () => {
  it("dòng đúng 75 byte giữ nguyên", () => {
    const line = "X".repeat(75);
    expect(foldLine(line)).toBe(line);
  });
  it("dòng 76 ký tự ASCII gập thành 2 dòng, mỗi dòng ≤ 75 byte, nối lại đúng nội dung", () => {
    const line = "SUMMARY:" + "a".repeat(68);
    const parts = foldLine(line).split("\r\n");
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => octets(p) <= 75)).toBe(true);
    expect(parts[1].startsWith(" ")).toBe(true);
    expect(unfold(parts)).toBe(line);
  });
  it("dòng rất dài: mọi dòng ≤ 75 byte, bỏ khoảng trắng đầu rồi nối lại được dòng gốc", () => {
    const line = "DESCRIPTION:" + "xyz ".repeat(100);
    const parts = foldLine(line).split("\r\n");
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => octets(p) <= 75)).toBe(true);
    expect(unfold(parts)).toBe(line);
  });
  it("không chẻ đôi ký tự UTF-8 nhiều byte (tiếng Việt)", () => {
    const line = "LOCATION:" + "Đường Nguyễn Thị Minh Khai, Phường Bến Nghé, Quận 1 ".repeat(3);
    const parts = foldLine(line).split("\r\n");
    expect(parts.every((p) => octets(p) <= 75)).toBe(true);
    const joined = unfold(parts);
    expect(joined).toBe(line);
    expect(joined).not.toContain("�");
  });
});

describe("buildIcs", () => {
  const ics = buildIcs([EVENT], NOW);
  const lines = ics.split("\r\n");

  it("khung VCALENDAR, xuống dòng CRLF, kết thúc bằng CRLF", () => {
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines).toContain("METHOD:PUBLISH");
    expect(lines[lines.length - 2]).toBe("END:VCALENDAR");
    expect(lines[lines.length - 1]).toBe("");
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("VEVENT có UID ổn định, giờ UTC Z, DTSTAMP từ now", () => {
    expect(lines).toContain("UID:booking-000123@sports-facility.local");
    expect(lines).toContain("DTSTART:20261202T110000Z");
    expect(lines).toContain("DTEND:20261202T123000Z");
    expect(lines).toContain("DTSTAMP:20261128T030405Z");
  });

  it("SUMMARY và LOCATION được escape; DESCRIPTION chỉ có khi có mô tả", () => {
    expect(lines).toContain("SUMMARY:Đặt sân: Sân 1");
    expect(lines).toContain("LOCATION:Sân 1\\, 12 Đường A\\, Quận 3");
    expect(lines.some((l) => l.startsWith("DESCRIPTION"))).toBe(false);
    const withDesc = buildIcs([{ ...EVENT, description: "Mã đơn #000123\nTại sân" }], NOW);
    expect(withDesc).toContain("DESCRIPTION:Mã đơn #000123\\nTại sân");
  });

  it("nhiều buổi thì nhiều VEVENT, giữ thứ tự", () => {
    const second: IcsEvent = { ...EVENT, uid: "booking-000124@x", startAt: "2026-12-09T11:00:00Z" };
    const out = buildIcs([EVENT, second], NOW);
    expect(out.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(out.indexOf("000123")).toBeLessThan(out.indexOf("000124"));
  });

  it("không có sự kiện vẫn là VCALENDAR hợp lệ", () => {
    const empty = buildIcs([], NOW);
    expect(empty).not.toContain("BEGIN:VEVENT");
    expect(empty).toContain("END:VCALENDAR");
  });

  it("mọi dòng ≤ 75 byte kể cả khi địa chỉ rất dài", () => {
    const long = buildIcs(
      [{ ...EVENT, location: "Số 1, ".repeat(40), summary: "Đặt sân ".repeat(20) }],
      NOW,
    );
    expect(long.split("\r\n").every((l) => octets(l) <= 75)).toBe(true);
  });
});

describe("mapsSearchUrl", () => {
  it("mã hoá địa chỉ vào tham số query", () => {
    const url = mapsSearchUrl("12 Đường A, Quận 3 & Q.1");
    expect(url.startsWith("https://www.google.com/maps/search/?api=1&query=")).toBe(true);
    expect(url).not.toContain(" ");
    expect(new URL(url).searchParams.get("query")).toBe("12 Đường A, Quận 3 & Q.1");
  });
});
