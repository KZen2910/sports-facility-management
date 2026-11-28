import QRCode from "qrcode";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cameraErrorStatus, createCodeReader, decodeQrFromPixels } from "./scanner";

/** Vẽ QR (qrcode) thành điểm ảnh RGBA nền trắng, mỗi ô `scale` điểm, lề 4 ô. */
function qrPixels(text: string, scale = 4) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const side = (n + 8) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const i = (((y + 4) * scale + dy) * side + (x + 4) * scale + dx) * 4;
          pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
        }
      }
    }
  }
  return { pixels, side };
}

describe("decodeQrFromPixels (jsqr) với ảnh do qrcode tạo", () => {
  it("đọc lại đúng chuỗi mã check-in", async () => {
    const code = "SFC1.123.1795000000.AbCdEfGhIjKlMnOpQrSt-_";
    const { pixels, side } = qrPixels(code);
    expect(await decodeQrFromPixels(pixels, side, side)).toBe(code);
  });

  it("ảnh trắng không có mã → null", async () => {
    const side = 100;
    expect(
      await decodeQrFromPixels(new Uint8ClampedArray(side * side * 4).fill(255), side, side),
    ).toBeNull();
  });
});

describe("cameraErrorStatus", () => {
  it.each([
    ["NotAllowedError", "denied"],
    ["SecurityError", "denied"],
    ["NotFoundError", "no-camera"],
    ["OverconstrainedError", "no-camera"],
    ["NotReadableError", "error"],
    ["AbortError", "error"],
  ])("%s → %s", (name, status) => {
    const error = new Error("x");
    error.name = name;
    expect(cameraErrorStatus(error)).toBe(status);
  });

  it("giá trị lạ → error", () => {
    expect(cameraErrorStatus("x")).toBe("error");
  });
});

describe("createCodeReader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("có BarcodeDetector hỗ trợ qr_code → dùng nó", async () => {
    class FakeDetector {
      static getSupportedFormats = async () => ["qr_code", "ean_13"];
      detect = async () => [{ rawValue: "SFC1.1.2.x" }];
    }
    vi.stubGlobal("BarcodeDetector", FakeDetector);
    const reader = await createCodeReader();
    expect(reader.kind).toBe("barcode-detector");
    expect(await reader.read({} as HTMLVideoElement)).toBe("SFC1.1.2.x");
  });

  it("BarcodeDetector không hỗ trợ qr_code → jsqr", async () => {
    class FakeDetector {
      static getSupportedFormats = async () => ["ean_13"];
    }
    vi.stubGlobal("BarcodeDetector", FakeDetector);
    vi.stubGlobal("document", { createElement: () => ({}) });
    expect((await createCodeReader()).kind).toBe("jsqr");
  });

  it("không có BarcodeDetector → jsqr", async () => {
    vi.stubGlobal("document", { createElement: () => ({}) });
    expect((await createCodeReader()).kind).toBe("jsqr");
  });
});
