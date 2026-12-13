"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import { useImageUpload } from "@/features/venues/hooks/use-image-upload";
import type { CurrentUser } from "@/features/auth/types";
import { newUuid } from "@/lib/uuid";
import { profileMediaErrorMessage, type ProfileImageKind } from "@/lib/error-messages";
import { PROFILE_UPLOAD_OPTIONS } from "../media-api";

// Một lần tải ảnh hồ sơ: chọn file → xem trước + tiến độ → áp dụng ngay khi xong (BR-11, Q14): ghi
// PublicUser mới vào ["me"] nên header đổi theo, không cần tải lại. Chỉ một ảnh một lúc cho mỗi ô.

export type ProfileImageUpload =
  | { status: "idle" }
  | { status: "uploading"; progress: number; previewUrl: string }
  | { status: "error"; code: string; message: string };

export function useProfileImage(kind: ProfileImageKind, onError?: (code: string) => void) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<ProfileImageUpload>({ status: "idle" });
  const uidRef = useRef<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  const releasePreview = useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
  }, []);

  const queue = useImageUpload(
    {
      onProgress: (uid, percent) => {
        if (uid !== uidRef.current) return;
        setState((prev) => (prev.status === "uploading" ? { ...prev, progress: percent } : prev));
      },
      onDone: (uid, user: CurrentUser) => {
        if (uid !== uidRef.current) return;
        uidRef.current = null;
        releasePreview();
        setState({ status: "idle" });
        queryClient.setQueryData(ME_QUERY_KEY, user);
      },
      onError: (uid, code) => {
        if (uid !== uidRef.current) return;
        releasePreview();
        setState({ status: "error", code, message: profileMediaErrorMessage(code, kind) });
        onErrorRef.current?.(code);
      },
    },
    undefined,
    PROFILE_UPLOAD_OPTIONS[kind],
  );

  useEffect(() => releasePreview, [releasePreview]);

  const start = (file: File) => {
    if (state.status === "uploading") return;
    releasePreview();
    const uid = newUuid();
    uidRef.current = uid;
    const previewUrl = URL.createObjectURL(file);
    previewRef.current = previewUrl;
    setState({ status: "uploading", progress: 0, previewUrl });
    queue.enqueue([{ uid, file }]);
  };

  const cancel = () => {
    const uid = uidRef.current;
    if (!uid) return;
    uidRef.current = null;
    queue.cancel(uid);
    releasePreview();
    setState({ status: "idle" });
    // Server có thể đã nhận đủ file và áp dụng ảnh: hỏi lại người dùng thật (design 5)
    void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY, exact: true });
  };

  const dismissError = () => setState({ status: "idle" });

  return { state, start, cancel, dismissError };
}
