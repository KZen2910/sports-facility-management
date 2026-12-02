import { describe, expect, it } from "vitest";
import {
  SYSTEM_FALLBACK_TEXT,
  closeReasonText,
  dutyLine,
  senderLabelForCustomer,
  senderLabelForStaff,
  summaryLines,
  systemText,
} from "./labels";
import type { ChatMessage } from "./types";

const staffMessage = (role: "STAFF" | "ADMIN" | "CUSTOMER"): ChatMessage => ({
  id: 1,
  conversationId: 1,
  kind: "TEXT",
  text: "x",
  sender: { name: "Lan", role },
  clientMsgId: null,
  createdAt: "2026-12-01T03:00:00.000Z",
});

describe("labels", () => {
  it("TC-212: tin SYSTEM dịch theo mã và theo phía người xem", () => {
    expect(systemText("CLOSED_BY_CUSTOMER", "staff")).toBe("Khách đã kết thúc trò chuyện");
    expect(systemText("CLOSED_BY_CUSTOMER", "customer")).toBe("Bạn đã kết thúc trò chuyện");
    expect(systemText("CLOSED_BY_STAFF", "customer")).toBe("Nhân viên đã kết thúc trò chuyện");
    expect(systemText("CLOSED_INACTIVE", "customer")).toBe(
      "Cuộc trò chuyện đã tự kết thúc do không có tin mới",
    );
    expect(systemText("CUSTOMER_DEACTIVATED", "staff")).toBe("Tài khoản khách đã ngừng");
  });

  it("TC-212: mã lạ hoặc thiếu không crash", () => {
    expect(systemText("MA_LA", "customer")).toBe(SYSTEM_FALLBACK_TEXT);
    expect(systemText(undefined, "staff")).toBe(SYSTEM_FALLBACK_TEXT);
  });

  it("closeReasonText theo lý do kết thúc", () => {
    expect(closeReasonText("STAFF", "customer")).toBe("Nhân viên đã kết thúc trò chuyện");
    expect(closeReasonText(null, "customer")).toBe("Cuộc trò chuyện đã kết thúc");
  });

  it("TC-209: nhãn người gửi cho khách", () => {
    expect(senderLabelForCustomer(staffMessage("STAFF"), "Ánh Dương")).toBe(
      "Lan – Nhân viên Ánh Dương",
    );
    expect(senderLabelForCustomer(staffMessage("ADMIN"), "Ánh Dương")).toBe("Lan – Quản lý");
    expect(senderLabelForCustomer(staffMessage("CUSTOMER"), "Ánh Dương")).toBeNull();
    expect(senderLabelForCustomer({ ...staffMessage("STAFF"), sender: null }, "x")).toBeNull();
  });

  it("TC-210: phía nhân viên thấy tên đầy đủ và cờ Quản lý", () => {
    expect(senderLabelForStaff(staffMessage("STAFF"))).toEqual({ name: "Lan", admin: false });
    expect(senderLabelForStaff(staffMessage("ADMIN"))).toEqual({ name: "Lan", admin: true });
  });

  it("summaryLines: mỗi câu một dòng, bỏ dòng trống", () => {
    expect(summaryLines("Cách đặt sân\n\nHuỷ đơn\n")).toEqual(["Cách đặt sân", "Huỷ đơn"]);
  });

  it("TC-231 / TC-232 / TC-234: dòng giờ trực theo máy chủ, giữ 24:00, cụm không nhân viên giống cụm thường", () => {
    const venue = { name: "Ánh Dương", openTime: "06:00", closeTime: "23:00" };
    expect(dutyLine(venue, true)).toBe("Nhân viên Ánh Dương sẽ trả lời bạn sớm");
    expect(dutyLine(venue, false)).toBe(
      "Ngoài giờ trực (06:00–23:00). Bạn cứ để lại lời nhắn, nhân viên sẽ trả lời khi vào ca",
    );
    expect(dutyLine({ ...venue, closeTime: "24:00" }, false)).toContain("06:00–24:00");
    expect(dutyLine({ ...venue, closeTime: "24:00" }, false)).not.toContain("00:00)");
  });
});
