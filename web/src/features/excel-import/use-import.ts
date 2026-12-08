"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { adminKeys } from "@/features/venues/api";
import { pricingKeys } from "@/features/pricing/api";
import { isApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { confirmImport, uploadPreview } from "./api";
import { checkFile } from "./file-check";
import {
  IMPORT_MESSAGES,
  IMPORT_UNCERTAIN_MESSAGE,
  importErrorMessage,
  isDemoReadonly,
  isDiscardError,
  isForbiddenImport,
  isOutcomeUncertain,
  isRetryable,
} from "./errors";
import { pricingPath } from "./constants";
import type { ConfirmResult, PreviewData, PreviewOutcome } from "./types";

// Máy trạng thái của màn "Nhập từ Excel" (design excel-import 5.1):
//   idle → reading → fileError | preview(errors | noChange | ready) → confirming → done
//   - Đang đọc / đang ghi thì KHÔNG nhận file khác (QA-1). Đã có xem trước mà chọn file mới thì bỏ bản
//     cũ; mỗi lần đọc có số thứ tự nên kết quả của request cũ về muộn không ghi đè state mới.
//   - Xác nhận chặn bấm đôi bằng ref đặt ĐỒNG BỘ (không chỉ bằng nút khoá).
//   - Bản xem trước hết hạn (now ≥ expiresAt, QA-12) → về idle kèm toast.
//   - 409 IMPORT_STALE / 410 → toast, về idle. 503 / 500 / mạng → toast + "Thử lại", giữ xem trước.
//   - 403 DEMO_ACCOUNT_READONLY → toast, đánh dấu demo (giao diện đổi sang chế độ demo).
//   - 403 FORBIDDEN → router.refresh() để AreaGate báo quyền. 401: adminFetch chuyển /login?next=.

export type ImportState =
  | { kind: "idle" }
  | { kind: "reading"; fileName: string }
  | { kind: "fileError"; fileName: string; message: string }
  | { kind: "preview"; fileName: string; data: PreviewData; outcome: PreviewOutcome }
  | { kind: "confirming"; fileName: string; data: PreviewData }
  | { kind: "done"; result: ConfirmResult };

export const IDLE: ImportState = { kind: "idle" };

/** Kết luận của dữ liệu xem trước: lỗi dòng > không thay đổi > sẵn sàng. */
export function outcomeOf(data: PreviewData): PreviewOutcome {
  if (data.summary.errorCount > 0 || data.errors.length > 0) return "errors";
  if (data.previewId === null) return "noChange";
  return "ready";
}

const MAX_TIMER_MS = 2_147_000_000;

export function useImport(venueId: number | null) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [state, setState] = useState<ImportState>(IDLE);
  const [demo, setDemo] = useState(false);
  const stateRef = useRef<ImportState>(IDLE);
  const seqRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const confirmingRef = useRef(false);
  // Lần xác nhận trước hỏng kiểu không rõ server đã ghi chưa (mạng, 5xx): xem `isOutcomeUncertain`
  const uncertainRef = useRef(false);
  const mountedRef = useRef(true);
  const retryRef = useRef<() => Promise<void>>(async () => undefined);

  const put = useCallback((next: ImportState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const abortPending = useCallback(() => {
    seqRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  // Đổi cụm: bỏ mọi thứ của cụm cũ
  const lastVenue = useRef(venueId);
  useEffect(() => {
    if (lastVenue.current === venueId) return;
    lastVenue.current = venueId;
    if (confirmingRef.current) return;
    abortPending();
    put(IDLE);
  }, [venueId, abortPending, put]);

  const discard = useCallback(() => {
    if (confirmingRef.current) return;
    abortPending();
    put(IDLE);
  }, [abortPending, put]);

  const selectFile = useCallback(
    async (file: File) => {
      const current = stateRef.current;
      if (venueId === null || current.kind === "reading" || current.kind === "confirming") return;
      abortPending();
      const check = checkFile(file);
      if (!check.ok) {
        put({ kind: "fileError", fileName: file.name, message: check.message });
        return;
      }
      uncertainRef.current = false;
      const seq = seqRef.current;
      const controller = new AbortController();
      controllerRef.current = controller;
      put({ kind: "reading", fileName: file.name });
      try {
        const data = await uploadPreview(venueId, file, controller.signal);
        if (seq !== seqRef.current || !mountedRef.current) return;
        if (data.readOnly) setDemo(true);
        put({ kind: "preview", fileName: file.name, data, outcome: outcomeOf(data) });
      } catch (error) {
        if (seq !== seqRef.current || !mountedRef.current) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (isForbiddenImport(error)) router.refresh();
        put({
          kind: "fileError",
          fileName: file.name,
          message: importErrorMessage(error, "preview"),
        });
      } finally {
        if (seq === seqRef.current) controllerRef.current = null;
      }
    },
    [venueId, abortPending, put, router],
  );

  const confirm = useCallback(async (): Promise<void> => {
    const current = stateRef.current;
    if (confirmingRef.current || current.kind !== "preview" || current.outcome !== "ready") return;
    const previewId = current.data.previewId;
    if (previewId === null) return;
    confirmingRef.current = true;
    const wasUncertain = uncertainRef.current;
    put({ kind: "confirming", fileName: current.fileName, data: current.data });
    const invalidateAll = () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.venues() });
      void queryClient.invalidateQueries({ queryKey: adminKeys.venueDetails() });
      void queryClient.invalidateQueries({ queryKey: adminKeys.sports() });
      void queryClient.invalidateQueries({ queryKey: pricingKeys.all });
    };
    try {
      const result = await confirmImport(previewId);
      uncertainRef.current = false;
      if (!mountedRef.current) return;
      put({ kind: "done", result });
      invalidateAll();
    } catch (error) {
      if (!mountedRef.current) return;
      const message = importErrorMessage(error, "confirm");
      if (isDiscardError(error) && wasUncertain) {
        // Thử lại sau lỗi mạng mà bản xem trước đã bị dùng / hết hạn: dữ liệu có thể đã vào DB
        uncertainRef.current = false;
        toast.error(IMPORT_UNCERTAIN_MESSAGE, {
          action: { label: "Xem bảng giá", onClick: () => router.push(pricingPath(venueId ?? 0)) },
        });
        put(IDLE);
        invalidateAll();
      } else if (isDiscardError(error)) {
        toast.error(message);
        put(IDLE);
      } else {
        uncertainRef.current = isOutcomeUncertain(error);
        // Bản xem trước còn dùng được (API trả về trạng thái sẵn sàng) → giữ nguyên
        put(current);
        if (isDemoReadonly(error)) setDemo(true);
        if (isForbiddenImport(error)) router.refresh();
        if (isRetryable(error)) {
          toast.error(message, {
            action: { label: "Thử lại", onClick: () => void retryRef.current() },
          });
        } else if (!(isApiError(error) && error.status === 401)) {
          toast.error(message);
        }
      }
    } finally {
      confirmingRef.current = false;
    }
  }, [put, queryClient, router, venueId]);

  useEffect(() => {
    retryRef.current = confirm;
  }, [confirm]);

  // Hết hạn đúng lúc expiresAt (now ≥ expiresAt) → bỏ bản xem trước, quay về bước chọn file
  const expiresAt =
    state.kind === "preview" && state.outcome === "ready" ? state.data.expiresAt : null;
  useEffect(() => {
    if (expiresAt === null) return;
    const wait = Math.min(Math.max(0, new Date(expiresAt).getTime() - Date.now()), MAX_TIMER_MS);
    const timer = setTimeout(() => {
      if (confirmingRef.current) return;
      toast.error(IMPORT_MESSAGES.expired);
      abortPending();
      put(IDLE);
    }, wait);
    return () => clearTimeout(timer);
  }, [expiresAt, abortPending, put]);

  return {
    state,
    demo,
    reading: state.kind === "reading",
    confirming: state.kind === "confirming",
    selectFile,
    confirm,
    discard,
  };
}
