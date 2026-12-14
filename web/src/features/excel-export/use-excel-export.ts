"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { fetchXlsx, buildExportUrl, saveBlob, type ExportFilters } from "./download";
import { isForbiddenExport } from "./errors";
import { fallbackFileName } from "./filename";

// Trạng thái một lần xuất (design excel-export 4): idle → running → done | error.
//   - Chặn bấm đôi bằng ref đặt ĐỒNG BỘ trước khi gọi fetch (AC-01.3), không chỉ bằng `disabled`.
//   - Huỷ request khi rời trang (unmount): không cập nhật state, không toast.
//   - Quá 90 giây phía client thì huỷ và báo lỗi chung (server tự cắt ở 60 giây).
//   - 401 → /login?next=<URL hiện tại> (useAuthRedirect); 403 → router.refresh() để AreaGate báo quyền.

export const EXPORT_CLIENT_TIMEOUT_MS = 90_000;

export type ExportPhase = "idle" | "running" | "done" | "error";
/** Xuất loại file khác (admin-analytics A6): URL và tên dự phòng riêng, cùng cơ chế chống bấm đôi / huỷ / timeout. */
export type ExportTarget = { url: string; fallbackName: string };
export type StartResult = { kind: "done" | "busy" | "aborted" } | { kind: "error"; error: unknown };

export function useExcelExport() {
  const router = useRouter();
  const [status, setStatus] = useState<ExportPhase>("idle");
  const [error, setError] = useState<unknown>(null);
  const [doneAt, setDoneAt] = useState<Date | null>(null);
  const runningRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const authRedirect = useAuthRedirect(status === "error" ? error : null);
  const forbidden = status === "error" && isForbiddenExport(error);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const start = useCallback(
    async (filters: ExportFilters, target?: ExportTarget): Promise<StartResult> => {
      if (runningRef.current) return { kind: "busy" };
      runningRef.current = true;
      const controller = new AbortController();
      controllerRef.current = controller;
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, EXPORT_CLIENT_TIMEOUT_MS);
      setStatus("running");
      setError(null);
      try {
        const file = await fetchXlsx(target?.url ?? buildExportUrl(filters), {
          signal: controller.signal,
          fallbackName: target?.fallbackName ?? fallbackFileName(filters.from, filters.to),
        });
        saveBlob(file);
        if (mountedRef.current) {
          setDoneAt(new Date());
          setStatus("done");
        }
        return { kind: "done" };
      } catch (cause) {
        const aborted = cause instanceof DOMException && cause.name === "AbortError";
        if (aborted && !timedOut) return { kind: "aborted" }; // rời trang: im lặng
        const failure = aborted ? new ApiError(0, NETWORK_ERROR, "Quá thời gian chờ") : cause;
        if (mountedRef.current) {
          setError(failure);
          setStatus("error");
        }
        return { kind: "error", error: failure };
      } finally {
        clearTimeout(timer);
        runningRef.current = false;
        controllerRef.current = null;
      }
    },
    [],
  );

  const reset = useCallback(() => {
    if (runningRef.current) return;
    setStatus("idle");
    setError(null);
  }, []);

  return {
    status,
    running: status === "running",
    error: status === "error" ? error : null,
    doneAt,
    /** Đang chuyển trang đăng nhập / chờ AreaGate: nơi dùng không hiện thêm lỗi. */
    sessionIssue: authRedirect || forbidden,
    start,
    reset,
  };
}
