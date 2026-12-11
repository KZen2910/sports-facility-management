import { beforeEach, describe, expect, it, vi } from "vitest";

// TC-551 (BR-08): chủ đề Noel KHÔNG được đổi cách tạo QR: mức sửa lỗi M, lề 2 module, đen / trắng.

const toDataURL = vi.hoisted(() => vi.fn(async () => "data:image/png;base64,AAAA"));
vi.mock("qrcode", () => ({ toDataURL }));

import { QR_COLORS, qrDataUrl } from "./qr-image";

beforeEach(() => toDataURL.mockClear());

describe("qrDataUrl", () => {
  it("giữ nguyên tuỳ chọn: mức M, margin 2, đen trên trắng", async () => {
    await qrDataUrl("SFC1.x.y.z");
    expect(toDataURL).toHaveBeenCalledWith("SFC1.x.y.z", {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 512,
      color: { dark: "#000000", light: "#ffffff" },
    });
    expect(QR_COLORS).toEqual({ dark: "#000000", light: "#ffffff" });
  });
});
