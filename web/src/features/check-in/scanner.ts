// Đọc mã QR từ khung hình camera: dùng BarcodeDetector của trình duyệt khi có (Chrome / Edge / Android),
// không thì jsqr trên canvas (Safari, Firefox). Cả hai trả về chuỗi nội dung hoặc null.

/** Phần của BarcodeDetector (chưa có trong lib.dom) mà code này dùng. */
type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
};
type BarcodeDetectorCtor = {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

export type ReaderKind = "barcode-detector" | "jsqr";

export type CodeReader = {
  kind: ReaderKind;
  /** Đọc một khung hình; null khi chưa thấy mã. */
  read: (video: HTMLVideoElement) => Promise<string | null>;
};

/** Giải mã QR trong dữ liệu điểm ảnh RGBA (jsqr). Tách riêng để test không cần canvas. */
export async function decodeQrFromPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  return jsQR(pixels, width, height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/** Cạnh dài nhất của khung hình đưa vào jsqr: đủ nét để đọc QR, nhẹ cho máy yếu. */
export const MAX_SCAN_SIDE = 640;

function jsqrReader(): CodeReader {
  const canvas = document.createElement("canvas");
  return {
    kind: "jsqr",
    async read(video) {
      const { videoWidth: vw, videoHeight: vh } = video;
      if (!vw || !vh) return null;
      const scale = Math.min(1, MAX_SCAN_SIDE / Math.max(vw, vh));
      const width = Math.round(vw * scale);
      const height = Math.round(vh * scale);
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(video, 0, 0, width, height);
      return decodeQrFromPixels(context.getImageData(0, 0, width, height).data, width, height);
    },
  };
}

/** BarcodeDetector hỗ trợ "qr_code" thì dùng, không thì jsqr. */
export async function createCodeReader(): Promise<CodeReader> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (Detector) {
    try {
      const formats = (await Detector.getSupportedFormats?.()) ?? ["qr_code"];
      if (formats.includes("qr_code")) {
        const detector = new Detector({ formats: ["qr_code"] });
        return {
          kind: "barcode-detector",
          async read(video) {
            const found = await detector.detect(video);
            return found[0]?.rawValue ?? null;
          },
        };
      }
    } catch {
      // BarcodeDetector có nhưng lỗi (thiếu dịch vụ nhận dạng của hệ điều hành): dùng jsqr
    }
  }
  return jsqrReader();
}

export type CameraStatus =
  | "idle"
  | "starting"
  | "scanning"
  /** Chưa cấp / đã từ chối quyền camera. */
  | "denied"
  /** Máy không có camera (hoặc không có camera phù hợp). */
  | "no-camera"
  /** Trình duyệt không có getUserMedia (http không phải localhost, trình duyệt cũ). */
  | "unsupported"
  /** Camera đang bị ứng dụng khác dùng hoặc lỗi khác. */
  | "error";

/** Trạng thái giao diện theo lỗi của getUserMedia. */
export function cameraErrorStatus(error: unknown): CameraStatus {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "no-camera";
    default:
      return "error";
  }
}
