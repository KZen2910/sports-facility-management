import { afterEach, describe, expect, it, vi } from "vitest";
import { isMascot3dEnabled } from "../../config";

// Cờ NEXT_PUBLIC_MASCOT_3D: mặc định TẮT (luôn 2.5D, không tải Three.js); chỉ true/1/on mới bật.

describe("isMascot3dEnabled", () => {
  it.each(["true", "TRUE", "1", "on", "ON", " True "])("%j → bật", (raw) => {
    expect(isMascot3dEnabled(raw)).toBe(true);
  });

  it.each([undefined, "", "false", "FALSE", "0", "off", "yes", "2"])(
    "%j → tắt (mặc định)",
    (raw) => {
      expect(isMascot3dEnabled(raw)).toBe(false);
    },
  );
});

describe("otterSkin theo NEXT_PUBLIC_MASCOT_3D", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function loadSkin(value: string | undefined) {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_MASCOT_3D", value);
    return (await import("./index")).otterSkin;
  }

  it("true → có load3D (bật 3D)", async () => {
    const skin = await loadSkin("true");
    expect(typeof skin.load3D).toBe("function");
  });

  it("không đặt biến → không có load3D: mascot-stage giữ 2.5D, không nạp chunk 3D", async () => {
    const skin = await loadSkin(undefined);
    expect(skin.load3D).toBeUndefined();
    // phần 2.5D vẫn đủ
    expect(skin.Flat).toBeTypeOf("function");
    expect(skin.Badge).toBeTypeOf("function");
  });
});
