import type { Active, Over } from "@dnd-kit/core";
import { describe, expect, it } from "vitest";
import { SCREEN_READER_INSTRUCTIONS, makeAnnouncements } from "./announcements";

// tasks TC-150 (bắt buộc): câu tiếng Việt, tên cột theo nhãn "Mới / Đã giao / Đang làm / Xong".

const active = { id: 7 } as Active;
const over = { id: 12 } as Over;

const announcements = makeAnnouncements((_, overId) => ({
  title: "Thay lưới sân 2",
  status: overId === null ? "ASSIGNED" : "IN_PROGRESS",
  position: overId === null ? 1 : 2,
}));

describe("TC-150 announcements", () => {
  it("đủ 4 câu và hướng dẫn", () => {
    expect(announcements.onDragStart({ active })).toBe("Đã nhấc Thay lưới sân 2");
    expect(announcements.onDragOver({ active, over })).toBe(
      "Thay lưới sân 2 đang ở cột Đang làm, vị trí 2",
    );
    expect(announcements.onDragEnd({ active, over })).toBe("Đã thả vào cột Đang làm, vị trí 2");
    expect(announcements.onDragCancel({ active, over: null })).toBe(
      "Đã huỷ kéo, Thay lưới sân 2 về chỗ cũ",
    );
    expect(SCREEN_READER_INSTRUCTIONS.draggable).toBe(
      "Nhấn Space hoặc Enter để nhấc thẻ. Dùng phím mũi tên để di chuyển, Space hoặc Enter để thả, Esc để huỷ.",
    );
  });

  it("không tìm thấy thẻ → không đọc gì (không rơi về câu tiếng Anh)", () => {
    const silent = makeAnnouncements(() => null);
    expect(silent.onDragStart({ active })).toBeUndefined();
    expect(silent.onDragOver({ active, over: null })).toBeUndefined();
    // Ở trên chính nó (ngay khi nhấc) → không đè câu "Đã nhấc"
    expect(announcements.onDragOver({ active, over: { id: 7 } as Over })).toBeUndefined();
  });

  it("thả ra ngoài mọi vùng (over = null) → đọc câu huỷ, không phải 'Đã thả…'", () => {
    expect(announcements.onDragEnd({ active, over: null })).toBe(
      "Đã huỷ kéo, Thay lưới sân 2 về chỗ cũ",
    );
  });
});
