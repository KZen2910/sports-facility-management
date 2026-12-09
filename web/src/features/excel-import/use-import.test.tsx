// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { useImport } from "./use-import";
import {
  PREVIEW_ERRORS,
  PREVIEW_NO_CHANGE,
  PREVIEW_OK,
  makeClient,
  withClient,
  xlsxFile,
} from "./test-support";
import type { PreviewData } from "./types";

// excel-import TC-K08, K09, K22, K24 + hết hạn (K20) của máy trạng thái.

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const toastError = vi.fn();
vi.mock("@/lib/toast", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));
const uploadPreview = vi.fn();
const confirmImport = vi.fn();
vi.mock("./api", () => ({
  uploadPreview: (...a: unknown[]) => uploadPreview(...a),
  confirmImport: (...a: unknown[]) => confirmImport(...a),
}));

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const err = (status: number, code: string) => new ApiError(status, code, "x");
const setup = (client = makeClient()) =>
  renderHook(() => useImport(7), { wrapper: withClient(client) });

const readyHook = async (data: PreviewData = PREVIEW_OK) => {
  uploadPreview.mockResolvedValueOnce(data);
  const hook = setup();
  await act(async () => hook.result.current.selectFile(xlsxFile()));
  return hook;
};

beforeEach(() => {
  [refresh, toastError, uploadPreview, confirmImport].forEach((f) => f.mockReset());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("chọn file và xem trước", () => {
  it("idle → reading → preview(ready | errors | noChange)", async () => {
    const d = deferred<PreviewData>();
    uploadPreview.mockReturnValueOnce(d.promise);
    const { result } = setup();
    expect(result.current.state.kind).toBe("idle");
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.selectFile(xlsxFile());
    });
    expect(result.current.state.kind).toBe("reading");
    await act(async () => {
      d.resolve(PREVIEW_OK);
      await pending;
    });
    expect(result.current.state).toMatchObject({ kind: "preview", outcome: "ready" });

    uploadPreview.mockResolvedValueOnce(PREVIEW_ERRORS);
    await act(async () => result.current.selectFile(xlsxFile()));
    expect(result.current.state).toMatchObject({ kind: "preview", outcome: "errors" });
    uploadPreview.mockResolvedValueOnce(PREVIEW_NO_CHANGE);
    await act(async () => result.current.selectFile(xlsxFile()));
    expect(result.current.state).toMatchObject({ kind: "preview", outcome: "noChange" });
  });

  it("QA-1: đang đọc thì không nhận file khác", async () => {
    const d = deferred<PreviewData>();
    uploadPreview.mockReturnValueOnce(d.promise);
    const { result } = setup();
    act(() => void result.current.selectFile(xlsxFile("a.xlsx")));
    await act(async () => result.current.selectFile(xlsxFile("b.xlsx")));
    expect(uploadPreview).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(PREVIEW_OK));
  });

  it("file sai đuôi / quá lớn: lỗi file, không gọi API", async () => {
    const { result } = setup();
    await act(async () => result.current.selectFile(xlsxFile("a.csv")));
    expect(result.current.state).toMatchObject({
      kind: "fileError",
      message: "Chỉ nhận file .xlsx theo mẫu",
    });
    await act(async () => result.current.selectFile(xlsxFile("a.xlsx", 1024 * 1024 + 1)));
    expect(result.current.state).toMatchObject({ message: "File quá lớn (tối đa 1 MB)" });
    expect(uploadPreview).not.toHaveBeenCalled();
  });

  it.each([
    [err(429, "TOO_MANY_REQUESTS"), "Bạn thao tác quá nhanh, vui lòng thử lại sau 15 phút"],
    [err(429, "IMPORT_IN_PROGRESS"), "Đang đọc một file khác, vui lòng chờ"],
    [err(503, "SERVER_BUSY"), "Máy chủ đang bận, vui lòng thử lại"],
    [err(422, "IMPORT_TEMPLATE_MISMATCH"), "File không đúng mẫu, vui lòng tải file mẫu mới"],
  ])("lỗi cấp file %#", async (error, message) => {
    uploadPreview.mockRejectedValueOnce(error);
    const { result } = setup();
    await act(async () => result.current.selectFile(xlsxFile()));
    expect(result.current.state).toMatchObject({ kind: "fileError", message });
  });

  it("K08: chọn file mới khi đã có xem trước → huỷ request cũ, kết quả muộn không ghi đè", async () => {
    const hook = await readyHook();
    const first = deferred<PreviewData>();
    const second = deferred<PreviewData>();
    uploadPreview.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    // Một lần đọc dở rồi huỷ bằng discard (rời trang) – mô phỏng request cũ về muộn
    act(() => void hook.result.current.selectFile(xlsxFile("1.xlsx")));
    const signal = uploadPreview.mock.calls[1][2] as AbortSignal;
    act(() => hook.result.current.discard());
    expect(signal.aborted).toBe(true);
    expect(hook.result.current.state.kind).toBe("idle");
    act(() => void hook.result.current.selectFile(xlsxFile("2.xlsx")));
    await act(async () => second.resolve({ ...PREVIEW_OK, previewId: "SECONDxxxxxxxxxxxxxxxx" }));
    await act(async () => first.resolve({ ...PREVIEW_OK, previewId: "FIRSTxxxxxxxxxxxxxxxxx" }));
    expect(hook.result.current.state).toMatchObject({ kind: "preview" });
    expect((hook.result.current.state as { data: PreviewData }).data.previewId).toBe(
      "SECONDxxxxxxxxxxxxxxxx",
    );
  });
});

describe("xác nhận", () => {
  it("K22: bấm đúp chỉ gửi 1 request; thành công → done + invalidate", async () => {
    const client = makeClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    uploadPreview.mockResolvedValueOnce(PREVIEW_OK);
    const hook = renderHook(() => useImport(7), { wrapper: withClient(client) });
    await act(async () => hook.result.current.selectFile(xlsxFile()));
    const d = deferred<unknown>();
    confirmImport.mockReturnValueOnce(d.promise);
    act(() => {
      void hook.result.current.confirm();
      void hook.result.current.confirm();
    });
    expect(hook.result.current.state.kind).toBe("confirming");
    expect(confirmImport).toHaveBeenCalledTimes(1);
    expect(confirmImport).toHaveBeenCalledWith("abcdefghijklmnopqrstuv");
    const result = { venueId: 7, courtsCreated: 1, courtsReplaced: 2, rulesWritten: 28 };
    await act(async () => d.resolve(result));
    expect(hook.result.current.state).toEqual({ kind: "done", result });
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toEqual(
      expect.arrayContaining(['["admin","venues"]', '["admin","venue"]', '["admin","pricing"]']),
    );
    // done → chọn file mới trở về xem trước
    uploadPreview.mockResolvedValueOnce(PREVIEW_OK);
    await act(async () => hook.result.current.selectFile(xlsxFile()));
    expect(hook.result.current.state.kind).toBe("preview");
  });

  it.each([
    [
      err(409, "IMPORT_STALE"),
      "Dữ liệu đã thay đổi từ lúc xem trước, vui lòng tải lại file để xem trước lần nữa",
    ],
    [err(410, "IMPORT_PREVIEW_EXPIRED"), "Bản xem trước đã hết hạn, vui lòng tải lại file"],
  ])("409 / 410 → toast, bỏ xem trước, về idle (%#)", async (error, message) => {
    const hook = await readyHook();
    confirmImport.mockRejectedValueOnce(error);
    await act(async () => hook.result.current.confirm());
    expect(toastError).toHaveBeenCalledWith(message);
    expect(hook.result.current.state.kind).toBe("idle");
  });

  it.each([
    [err(503, "SERVER_BUSY"), "Máy chủ đang bận, vui lòng thử lại"],
    [err(500, "INTERNAL_ERROR"), "Không nhập được, vui lòng thử lại"],
    [err(0, "NETWORK_ERROR"), "Không nhập được, vui lòng thử lại"],
  ])("503 / 500 / mạng → toast + Thử lại, giữ xem trước (%#)", async (error, message) => {
    const hook = await readyHook();
    confirmImport.mockRejectedValueOnce(error);
    await act(async () => hook.result.current.confirm());
    expect(hook.result.current.state).toMatchObject({ kind: "preview", outcome: "ready" });
    const [text, options] = toastError.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(text).toBe(message);
    expect(options.action.label).toBe("Thử lại");
    confirmImport.mockResolvedValueOnce({
      venueId: 7,
      courtsCreated: 0,
      courtsReplaced: 1,
      rulesWritten: 3,
    });
    await act(async () => options.action.onClick());
    await waitFor(() => expect(hook.result.current.state.kind).toBe("done"));
  });

  it("lỗi mạng rồi Thử lại nhận 410 → báo không chắc đã nhập chưa, invalidate, về idle", async () => {
    const client = makeClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    uploadPreview.mockResolvedValueOnce(PREVIEW_OK);
    const hook = renderHook(() => useImport(7), { wrapper: withClient(client) });
    await act(async () => hook.result.current.selectFile(xlsxFile()));
    confirmImport.mockRejectedValueOnce(err(0, "NETWORK_ERROR"));
    await act(async () => hook.result.current.confirm());
    expect(hook.result.current.state.kind).toBe("preview");
    spy.mockClear();
    toastError.mockClear();

    confirmImport.mockRejectedValueOnce(err(410, "IMPORT_PREVIEW_EXPIRED"));
    await act(async () => hook.result.current.confirm());
    const [text, options] = toastError.mock.calls[0] as [string, { action: { label: string } }];
    expect(text).toContain("Không chắc lần nhập trước đã thành công hay chưa");
    expect(options.action.label).toBe("Xem bảng giá");
    expect(hook.result.current.state.kind).toBe("idle");
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toEqual(
      expect.arrayContaining([
        '["admin","venues"]',
        '["admin","venue"]',
        '["admin","sports"]',
        '["admin","pricing"]',
      ]),
    );
  });

  it("503 SERVER_BUSY rồi 410 → vẫn câu hết hạn thường (server chưa ghi)", async () => {
    const hook = await readyHook();
    confirmImport.mockRejectedValueOnce(err(503, "SERVER_BUSY"));
    await act(async () => hook.result.current.confirm());
    toastError.mockClear();
    confirmImport.mockRejectedValueOnce(err(410, "IMPORT_PREVIEW_EXPIRED"));
    await act(async () => hook.result.current.confirm());
    expect(toastError).toHaveBeenCalledWith("Bản xem trước đã hết hạn, vui lòng tải lại file");
  });

  it("demo 403: toast câu demo, đánh dấu demo, giữ xem trước", async () => {
    const hook = await readyHook();
    confirmImport.mockRejectedValueOnce(err(403, "DEMO_ACCOUNT_READONLY"));
    await act(async () => hook.result.current.confirm());
    expect(toastError).toHaveBeenCalledWith(
      "Tài khoản demo chỉ xem trước được, không nhập dữ liệu",
    );
    expect(hook.result.current.demo).toBe(true);
    expect(hook.result.current.state.kind).toBe("preview");
  });

  it("TC-K31: preview readOnly: true → demo ngay, không cần chờ 403", async () => {
    const hook = await readyHook({ ...PREVIEW_OK, readOnly: true });
    expect(hook.result.current.demo).toBe(true);
    const normal = await readyHook();
    expect(normal.result.current.demo).toBe(false);
  });

  it("403 FORBIDDEN → router.refresh()", async () => {
    const hook = await readyHook();
    confirmImport.mockRejectedValueOnce(err(403, "FORBIDDEN"));
    await act(async () => hook.result.current.confirm());
    expect(refresh).toHaveBeenCalled();
  });

  it("không xác nhận được khi có lỗi dòng / không thay đổi", async () => {
    const hook = await readyHook(PREVIEW_ERRORS);
    await act(async () => hook.result.current.confirm());
    expect(confirmImport).not.toHaveBeenCalled();
  });
});

describe("K20: hết hạn", () => {
  it("now ≥ expiresAt → về idle kèm toast (QA-12)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-08T03:00:00.000Z"));
    uploadPreview.mockResolvedValueOnce({ ...PREVIEW_OK, expiresAt: "2026-12-08T03:30:00.000Z" });
    const hook = setup();
    await act(async () => hook.result.current.selectFile(xlsxFile()));
    await act(async () => vi.advanceTimersByTime(29 * 60_000 + 59_000));
    expect(hook.result.current.state.kind).toBe("preview");
    await act(async () => vi.advanceTimersByTime(1_000));
    expect(hook.result.current.state.kind).toBe("idle");
    expect(toastError).toHaveBeenCalledWith("Bản xem trước đã hết hạn, vui lòng tải lại file");
  });
});
