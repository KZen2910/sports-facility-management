import { vi } from "vitest";
import { XLSX_MIME } from "./download";

// Dùng chung cho test component của excel-export: file xlsx giả (có chữ ký EOCD ở cuối), phản hồi JSON
// lỗi, và fetch giả có thể giữ phản hồi lại để kiểm trạng thái "đang tạo file".

const EOCD = [0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)];

export const xlsxResponse = (fileName = "bao-cao-dat-san_2026-11-01_2026-11-30.xlsx"): Response =>
  new Response(new Uint8Array([...new Array<number>(20).fill(1), ...EOCD]), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${fileName}`,
    },
  });

export const errorResponse = (status: number, code: string): Response =>
  new Response(JSON.stringify({ error: { code, message: "message của API" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** fetch giả: mỗi lần gọi trả một Promise do test điều khiển (resolve / reject sau). */
export function deferredFetch() {
  const calls: Array<{
    url: string;
    resolve: (r: Response) => void;
    reject: (e: unknown) => void;
  }> = [];
  const fetchMock = vi.fn<typeof fetch>(
    (input) =>
      new Promise<Response>((resolve, reject) => {
        calls.push({ url: String(input), resolve, reject });
      }),
  );
  return { fetchMock, calls };
}
