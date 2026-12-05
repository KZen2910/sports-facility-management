// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR, isApiError } from "@/lib/api";
import {
  EXPORT_INTERRUPTED,
  REVOKE_DELAY_MS,
  XLSX_MIME,
  buildExportUrl,
  endsWithZipEnd,
  fetchXlsx,
  saveBlob,
} from "./download";

// excel-export TC-L01..L10: tải file bằng fetch + stream + Blob (design 4.1). fetch / ReadableStream giả.

const EOCD = [0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)];
const zip = (extra = 10): Uint8Array[] => [
  new Uint8Array(new Array<number>(extra).fill(7)),
  new Uint8Array(EOCD),
];
const bytes = (chunks: readonly Uint8Array[]) => chunks.reduce((n, c) => n + c.length, 0);

function streamOf(chunks: readonly Uint8Array[], failAfter?: number): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (failAfter !== undefined && index >= failAfter) {
        controller.error(new TypeError("network error"));
        return;
      }
      if (index < chunks.length) controller.enqueue(chunks[index++]);
      else controller.close();
    },
  });
}

const xlsx = (
  chunks: readonly Uint8Array[],
  headers: Record<string, string> = {},
  failAfter?: number,
) =>
  new Response(streamOf(chunks, failAfter), {
    status: 200,
    headers: { "Content-Type": XLSX_MIME, ...headers },
  });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiError = (status: number, code: string, message = "x") =>
  json(status, { error: { code, message } });

const fetchMock = vi.fn<typeof fetch>();
const create = vi.fn<(blob: Blob) => string>(() => "blob:fake");
const revoke = vi.fn<(url: string) => void>();

beforeEach(() => {
  fetchMock.mockReset();
  create.mockClear();
  revoke.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const FILTERS = { from: "2026-11-01", to: "2026-11-30" };
const opts = { fallbackName: "bao-cao-dat-san_2026-11-01_2026-11-30.xlsx" };

describe("TC-L01 tải thành công", () => {
  it("trả Blob xlsx + tên file; onBytes tăng đơn điệu; gửi cookie và Accept xlsx", async () => {
    const chunks = [new Uint8Array(5).fill(1), new Uint8Array(6).fill(2), ...zip(4)];
    fetchMock.mockResolvedValue(
      xlsx(chunks, {
        "Content-Disposition":
          "attachment; filename=\"bao-cao-dat-san_clb-sao-mai_2026-11-01_2026-11-30.xlsx\"; filename*=UTF-8''bao-cao-dat-san_clb-sao-mai_2026-11-01_2026-11-30.xlsx",
      }),
    );
    const seen: number[] = [];
    const file = await fetchXlsx("/api/x", { ...opts, onBytes: (n) => seen.push(n) });
    expect(file.blob.type).toBe(XLSX_MIME);
    expect(file.blob.size).toBe(bytes(chunks));
    expect(file.fileName).toBe("bao-cao-dat-san_clb-sao-mai_2026-11-01_2026-11-30.xlsx");
    expect(seen).toEqual([5, 11, 15, 37]);
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Accept")).toBe(XLSX_MIME);
  });
});

describe("TC-L02 / L06 lỗi JSON và phản hồi lạ", () => {
  const cases: Array<[number, string]> = [
    [422, "EXPORT_TOO_LARGE"],
    [400, "BAD_REQUEST"],
    [401, "UNAUTHORIZED"],
    [403, "FORBIDDEN"],
    [404, "VENUE_NOT_FOUND"],
    [429, "TOO_MANY_REQUESTS"],
    [429, "EXPORT_IN_PROGRESS"],
    [503, "SERVER_BUSY"],
  ];
  it.each(cases)("%i %s → ApiError đúng mã, không tạo blob", async (status, code) => {
    fetchMock.mockResolvedValue(apiError(status, code));
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect(isApiError(error) && error.code).toBe(code);
    expect(isApiError(error) && error.status).toBe(status);
    expect(create).not.toHaveBeenCalled();
  });

  it("500 thân HTML → INVALID_RESPONSE", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>lỗi</html>", { status: 500, headers: { "Content-Type": "text/html" } }),
    );
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe(INVALID_RESPONSE);
    expect(create).not.toHaveBeenCalled();
  });

  it("200 nhưng Content-Type text/html (proxy / trang đăng nhập) → coi là lỗi, không lưu", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html></html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    );
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe(INVALID_RESPONSE);
    expect(create).not.toHaveBeenCalled();
  });

  it("200 + application/json có error.code → dùng đúng mã", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "SERVER_BUSY", message: "x" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe("SERVER_BUSY");
  });
});

describe("TC-L03 lỗi mạng", () => {
  it("fetch reject → NETWORK_ERROR", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe(NETWORK_ERROR);
  });
});

describe("TC-L04 stream đứt giữa chừng", () => {
  it("reader ném lỗi sau 2 chunk → EXPORT_INTERRUPTED, không tạo blob / link", async () => {
    fetchMock.mockResolvedValue(xlsx([new Uint8Array(30), new Uint8Array(30), ...zip()], {}, 2));
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe(EXPORT_INTERRUPTED);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("TC-L05 kiểm phần kết thúc của file zip", () => {
  const rubbish = (n: number) => [new Uint8Array(n).fill(9)];
  const withEocdInMiddle = [new Uint8Array(EOCD), new Uint8Array(40).fill(9)];
  it.each<[string, Uint8Array[]]>([
    ["0 byte", []],
    ["10 byte", rubbish(10)],
    ["100 byte không có EOCD", rubbish(100)],
    ["EOCD nằm giữa nhưng 22 byte cuối là rác", withEocdInMiddle],
  ])("%s → EXPORT_INTERRUPTED", async (_, chunks) => {
    fetchMock.mockResolvedValue(xlsx(chunks));
    const error = await fetchXlsx(buildExportUrl(FILTERS), opts).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe(EXPORT_INTERRUPTED);
    expect(create).not.toHaveBeenCalled();
  });

  it("EOCD đúng ở byte cuối − 22, kể cả khi bị cắt thành nhiều chunk nhỏ", async () => {
    const whole = new Uint8Array([...new Array<number>(50).fill(1), ...EOCD]);
    const pieces = [whole.slice(0, 60), whole.slice(60, 65), whole.slice(65, 71), whole.slice(71)];
    expect(endsWithZipEnd(pieces, whole.length)).toBe(true);
    fetchMock.mockResolvedValue(xlsx(pieces));
    await expect(fetchXlsx("/x", opts)).resolves.toMatchObject({ fileName: opts.fallbackName });
  });
});

describe("TC-L08 dựng URL từ bộ lọc", () => {
  it("đủ tham số, q được mã hoá, không có page / id / recurringId / customerId", () => {
    const url = buildExportUrl({
      from: "2026-11-01",
      to: "2026-11-30",
      venueId: 2,
      courtId: 5,
      status: "CANCELLED",
      q: "Nguyễn & Ân=1#x",
      sort: "start_desc",
    });
    const params = new URL(url, "http://x").searchParams;
    expect(url.startsWith("/api/admin/exports/bookings?")).toBe(true);
    expect(Object.fromEntries(params)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      venueId: "2",
      courtId: "5",
      status: "CANCELLED",
      q: "Nguyễn & Ân=1#x",
      sort: "start_desc",
    });
    expect(url).not.toMatch(/page=|[?&]id=|recurringId|customerId/);
  });

  it("không gửi tham số rỗng / undefined; courtId bị bỏ khi không có venueId", () => {
    const url = buildExportUrl({ from: "2026-11-01", to: "2026-11-30", courtId: 5, q: "" });
    expect(url).toBe("/api/admin/exports/bookings?from=2026-11-01&to=2026-11-30");
  });
});

describe("TC-L09 lưu file", () => {
  it("createObjectURL 1 lần, <a download> click 1 lần rồi gỡ, revoke sau 1.000 ms", () => {
    vi.useFakeTimers();
    const clicks: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(`${this.download}|${this.getAttribute("href")}|${this.isConnected}`);
    });
    saveBlob({ blob: new Blob(["x"], { type: XLSX_MIME }), fileName: "a.xlsx" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(clicks).toEqual(["a.xlsx|blob:fake|true"]);
    expect(document.querySelector("a[download]")).toBeNull();
    vi.advanceTimersByTime(REVOKE_DELAY_MS - 1);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith("blob:fake");
    click.mockRestore();
  });
});

describe("TC-L10 huỷ giữa stream", () => {
  it("abort → reader.cancel(), ném AbortError, không tạo blob", async () => {
    const controller = new AbortController();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(4));
      },
      pull(c) {
        controller.abort();
        c.enqueue(new Uint8Array(4));
      },
      cancel,
    });
    fetchMock.mockResolvedValue(new Response(body, { headers: { "Content-Type": XLSX_MIME } }));
    const error = await fetchXlsx("/x", { ...opts, signal: controller.signal }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
    expect(cancel).toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
