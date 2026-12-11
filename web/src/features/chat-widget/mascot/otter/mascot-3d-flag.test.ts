import { afterEach, describe, expect, it, vi } from "vitest";
import { isMascot3dEnabled } from "../../config";

// Cờ NEXT_PUBLIC_MASCOT_3D: tắt Rái Cá 3D cho mọi người dùng (luôn 2.5D, không tải Three.js).

describe("isMascot3dEnabled", () => {
  it.each([undefined, "", "true", "1", "on", "yes", " TRUE "])("%j → bật (mặc định)", (raw) => {
    expect(isMascot3dEnabled(raw)).toBe(true);
  });

  it.each(["false", "FALSE", " False ", "0", "off", "OFF"])("%j → tắt", (raw) => {
    expect(isMascot3dEnabled(raw)).toBe(false);
  });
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

  it("không đặt biến → có load3D (3D bật như trước)", async () => {
    const skin = await loadSkin(undefined);
    expect(typeof skin.load3D).toBe("function");
  });

  it("false → không có load3D: mascot-stage giữ 2.5D, không nạp chunk 3D", async () => {
    const skin = await loadSkin("false");
    expect(skin.load3D).toBeUndefined();
    // phần 2.5D vẫn đủ
    expect(skin.Flat).toBeTypeOf("function");
    expect(skin.Badge).toBeTypeOf("function");
  });
});
