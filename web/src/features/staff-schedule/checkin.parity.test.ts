import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import { booking } from "./fixtures";
import { checkInState } from "./schedule";
import type { BookingStatus } from "./types";

// staff-schedule TC-081 (phần parity): nút check-in của web (checkInState) và phân loại lỗi của API
// (classifyCheckInFailure) cho cùng kết luận ở mọi mốc biên. Nạp code API trực tiếp từ api/src; thiếu
// api/ đã cài: máy dev bỏ qua, CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const rulesPath = apiFile("modules/bookings/booking.checkin.rules.ts");
const generatedClient = apiFile("generated/prisma/client.ts");
const apiAvailable = apiParityReady([rulesPath, generatedClient]);

type RulesModule = {
  CHECK_IN_OPENS_BEFORE_MINUTES: number;
  checkInWindow: (startAt: Date, endAt: Date) => { opensAt: Date; closesAt: Date };
  classifyCheckInFailure: (
    row: { status: BookingStatus; startAt: Date; endAt: Date } | null,
    now: Date,
  ) => { error: { code: string }; unclassified: boolean };
};

let rules: RulesModule;

beforeAll(async () => {
  if (!apiAvailable) return;
  rules = (await import(/* @vite-ignore */ pathToFileURL(rulesPath).href)) as RulesModule;
});

// Web OPEN ⇔ API "không rơi nhánh lỗi nào" (unclassified); còn lại khớp mã lỗi
const EXPECTED_CODE: Record<string, string | null> = {
  OPEN: null,
  TOO_EARLY: "CHECK_IN_TOO_EARLY",
  ENDED: "CHECK_IN_TOO_LATE",
  PENDING: "BOOKING_NOT_CHECKINABLE",
  CHECKED_IN: "BOOKING_ALREADY_CHECKED_IN",
  CANCELLED: "BOOKING_ALREADY_CANCELLED",
};

describe.skipIf(!apiAvailable)("TC-081 parity checkInState ↔ classifyCheckInFailure", () => {
  it("cửa sổ của API khớp checkIn.opensAt / closesAt trong dữ liệu mẫu (30 phút trước)", () => {
    const b = booking();
    const window = rules.checkInWindow(new Date(b.startAt), new Date(b.endAt));
    expect(rules.CHECK_IN_OPENS_BEFORE_MINUTES).toBe(30);
    expect(window.opensAt.toISOString()).toBe(b.checkIn.opensAt);
    expect(window.closesAt.toISOString()).toBe(b.checkIn.closesAt);
  });

  const statuses: BookingStatus[] = ["CONFIRMED", "PENDING", "CHECKED_IN", "CANCELLED"];
  const b = booking();
  const opensAt = Date.parse(b.checkIn.opensAt);
  const closesAt = Date.parse(b.checkIn.closesAt);
  const moments = [opensAt - 60_000, opensAt - 1, opensAt, opensAt + 1, closesAt - 1, closesAt];

  it.each(statuses)("trạng thái %s ở mọi mốc biên", (status) => {
    for (const now of moments) {
      const web = checkInState(booking({ status }), now);
      const api = rules.classifyCheckInFailure(
        { status, startAt: new Date(b.startAt), endAt: new Date(b.endAt) },
        new Date(now),
      );
      const expected = EXPECTED_CODE[web];
      if (expected === null) expect(api.unclassified).toBe(true);
      else {
        expect(api.unclassified).toBe(false);
        expect(api.error.code).toBe(expected);
      }
    }
  });
});
