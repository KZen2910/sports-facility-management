import { describe, expect, it, vi } from "vitest";

// venue-lightbox: lỗi tải chunk một lần không được giữ Promise bị từ chối mãi (phải thử lại được).

vi.mock("../lightbox/venue-lightbox", () => {
  throw new Error("mất mạng");
});

describe("loadLightbox", () => {
  it("sau một lần lỗi, lần gọi kế tiếp tạo Promise mới thay vì trả lại Promise bị từ chối", async () => {
    const { loadLightbox } = await import("./venue-photo-viewer");
    const first = loadLightbox();
    expect(loadLightbox()).toBe(first); // đang chờ: dùng chung một Promise
    await expect(first).rejects.toThrow();
    const second = loadLightbox();
    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow();
  });
});
