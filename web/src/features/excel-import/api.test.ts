import { afterEach, describe, expect, it, vi } from "vitest";
import { XLSX_MIME } from "@/features/excel-export/download";
import { confirmImport, templateUrl, uploadPreview } from "./api";
import { xlsxFile } from "./test-support";

// excel-import TC-K01: gửi file dạng byte thô, không multipart.

afterEach(() => vi.unstubAllGlobals());

const okResponse = (data: unknown) =>
  new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

describe("api", () => {
  it("uploadPreview: POST body = File, Content-Type xlsx, không FormData, tên file không đi theo", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(okResponse({ previewId: null }));
    vi.stubGlobal("fetch", fetchMock);
    const file = xlsxFile("CANARY-FILE-77.xlsx");
    await uploadPreview(7, file);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/imports/venues/7/preview");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(file);
    expect(init?.body).not.toBeInstanceOf(FormData);
    expect(init?.credentials).toBe("include");
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe(XLSX_MIME);
    expect(JSON.stringify([...headers])).not.toContain("CANARY");
    expect(String(url)).not.toContain("CANARY");
  });

  it("confirmImport chỉ gửi previewId", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(okResponse({ venueId: 7 }));
    vi.stubGlobal("fetch", fetchMock);
    await confirmImport("abc");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admin/imports/confirm");
    expect(JSON.parse(String(init?.body))).toEqual({ previewId: "abc" });
  });

  it("templateUrl", () => {
    expect(templateUrl(7)).toBe("/api/admin/imports/venues/7/template");
  });
});
