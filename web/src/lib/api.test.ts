import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR, apiFetch } from "./api";
import { DEFAULT_ERROR_MESSAGE, getErrorMessage } from "./error-messages";

const fetchMock = vi.fn<typeof fetch>();

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const captureError = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Lẽ ra phải ném lỗi");
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("apiFetch – thành công", () => {
  it("gọi đường dẫn tương đối, kèm cookie và trả body JSON", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { user: { id: 1 } }));

    const data = await apiFetch<{ user: { id: number } }>("/api/auth/me");

    expect(data).toEqual({ user: { id: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/auth/me");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Accept")).toBe("application/json");
  });

  it("gửi json kèm Content-Type và giữ method", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(201, { ok: true }));

    await apiFetch("/api/auth/login", { method: "POST", json: { email: "a@b.vn" } });

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ email: "a@b.vn" }));
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  });

  it("trả undefined khi 204 không có body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(apiFetch("/api/auth/logout", { method: "POST" })).resolves.toBeUndefined();
  });
});

describe("apiFetch – lỗi", () => {
  it("đọc { error: { code, message, details } } thành ApiError", async () => {
    const details = { email: ["Email không hợp lệ"] };
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, {
        error: { code: "BAD_REQUEST", message: "Dữ liệu không hợp lệ", details },
      }),
    );

    const error = await captureError(apiFetch("/api/auth/register", { method: "POST", json: {} }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: "BAD_REQUEST",
      message: "Dữ liệu không hợp lệ",
      details,
    });
  });

  it("lỗi không có details vẫn đọc được", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, { error: { code: "BOOKING_CONFLICT", message: "Trùng giờ" } }),
    );

    const error = await captureError(apiFetch("/api/bookings", { method: "POST", json: {} }));

    expect(error).toMatchObject({ status: 409, code: "BOOKING_CONFLICT", details: undefined });
  });

  it("body lỗi không đúng định dạng (HTML từ proxy) → INVALID_RESPONSE", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>Bad Gateway</html>", { status: 502 }));

    const error = await captureError(apiFetch("/api/auth/me"));

    expect(error).toMatchObject({ status: 502, code: INVALID_RESPONSE });
  });

  it("không kết nối được → ApiError status 0, NETWORK_ERROR", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const error = await captureError(apiFetch("/api/auth/me"));

    expect(error).toMatchObject({ status: 0, code: NETWORK_ERROR });
  });

  it("request bị huỷ giữ nguyên AbortError", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));

    const error = await captureError(apiFetch("/api/auth/me"));

    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ name: "AbortError" });
  });
});

describe("getErrorMessage", () => {
  const conflict = new ApiError(409, "BOOKING_CONFLICT", "Trùng giờ");

  it("ưu tiên bảng thông báo riêng của chức năng", () => {
    expect(getErrorMessage(conflict, { BOOKING_CONFLICT: "Khung giờ này đã có người đặt" })).toBe(
      "Khung giờ này đã có người đặt",
    );
  });

  it("dùng bảng chung cho mã lỗi chung", () => {
    expect(getErrorMessage(new ApiError(0, NETWORK_ERROR, "x"))).toMatch(/kết nối/);
    expect(getErrorMessage(new ApiError(429, "TOO_MANY_REQUESTS", "x"))).toMatch(/thử lại/);
  });

  it("mã lạ hoặc lỗi không phải ApiError → câu mặc định, không lộ chi tiết kỹ thuật", () => {
    expect(getErrorMessage(conflict)).toBe(DEFAULT_ERROR_MESSAGE);
    expect(getErrorMessage(new Error("ECONNREFUSED 127.0.0.1"))).toBe(DEFAULT_ERROR_MESSAGE);
  });
});

// excel-export TC-L37: readJson / isErrorBody export ra để download.ts dùng lại, hành vi giữ nguyên.
describe("readJson / isErrorBody (export dùng chung)", () => {
  it("readJson: JSON hợp lệ, thân rỗng, thân không phải JSON", async () => {
    const { readJson } = await import("./api");
    expect(await readJson(jsonResponse(200, { a: 1 }))).toEqual({ a: 1 });
    expect(await readJson(new Response(""))).toBeUndefined();
    expect(await readJson(new Response("<html>"))).toBeUndefined();
  });

  it("isErrorBody: chỉ nhận { error: { code, message } }", async () => {
    const { isErrorBody } = await import("./api");
    expect(isErrorBody({ error: { code: "X", message: "m" } })).toBe(true);
    expect(isErrorBody({ error: { code: "X" } })).toBe(false);
    expect(isErrorBody({ error: "x" })).toBe(false);
    expect(isErrorBody(null)).toBe(false);
    expect(isErrorBody(undefined)).toBe(false);
  });
});
