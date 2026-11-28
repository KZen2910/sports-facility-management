"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isCheckInCode, normalizeCode } from "./code";
import { cameraErrorStatus, createCodeReader, type CameraStatus, type CodeReader } from "./scanner";

// Camera + vòng đọc mã cho /staff/scan (design wave6 1.4). Camera chỉ chạy khi cần: tắt khi rời trang,
// khi tab bị ẩn (tự bật lại khi quay về nếu người dùng đang muốn quét), và khi đã đọc được mã.

/** Khoảng cách giữa hai lần đọc khung hình (ms): ~5 lần / giây, đủ nhanh mà không làm nóng máy. */
export const SCAN_INTERVAL_MS = 200;

type Options = {
  /** Gọi một lần khi đọc được mã đúng dạng (đã chuẩn hoá); hook tự tắt camera trước đó. */
  onCode: (code: string) => void;
};

export function useCodeScanner({ onCode }: Options) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readerRef = useRef<CodeReader | null>(null);
  /** Người dùng đang muốn quét (true từ lúc bấm bật tới lúc dừng chủ động / đọc được mã). */
  const wantedRef = useRef(false);
  /** Mỗi lần bật tăng một số: yêu cầu bật cũ trả về muộn thì bỏ. */
  const runRef = useRef(0);
  const onCodeRef = useRef(onCode);
  const [status, setStatus] = useState<CameraStatus>("idle");

  useEffect(() => {
    onCodeRef.current = onCode;
  });

  /** Tắt luồng camera và vòng đọc, không đổi ý muốn quét. */
  const release = useCallback(() => {
    runRef.current += 1;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    if (streamRef.current) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatus("unsupported");
      return;
    }
    wantedRef.current = true;
    const run = ++runRef.current;
    setStatus("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
    } catch (error) {
      if (run === runRef.current) setStatus(cameraErrorStatus(error));
      return;
    }
    if (run !== runRef.current || !wantedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    streamRef.current = stream;
    const video = videoRef.current;
    if (!video) {
      release();
      return;
    }
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      // play() bị ngắt khi tắt camera ngay lúc đang bật: bỏ qua
    }
    if (run !== runRef.current) return;
    setStatus("scanning");

    const tick = async () => {
      if (run !== runRef.current) return;
      try {
        readerRef.current ??= await createCodeReader();
        if (run !== runRef.current) return;
        if (video.readyState >= 2) {
          const raw = await readerRef.current.read(video);
          if (run !== runRef.current) return;
          if (raw && isCheckInCode(raw)) {
            wantedRef.current = false;
            release();
            setStatus("idle");
            onCodeRef.current(normalizeCode(raw));
            return;
          }
        }
      } catch {
        // một khung hình lỗi không dừng việc quét
      }
      timerRef.current = setTimeout(() => void tick(), SCAN_INTERVAL_MS);
    };
    void tick();
  }, [release]);

  /** Dừng chủ động (nút "Tắt camera", đã có kết quả). */
  const stop = useCallback(() => {
    wantedRef.current = false;
    release();
    setStatus("idle");
  }, [release]);

  useEffect(() => {
    const onHidden = () => {
      if (!streamRef.current && status !== "starting") return;
      release();
      setStatus("idle");
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHidden();
      else if (wantedRef.current && !streamRef.current) void start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHidden);
    };
  }, [release, start, status]);

  // Rời trang: tắt hẳn camera
  useEffect(() => {
    return () => {
      wantedRef.current = false;
      release();
    };
  }, [release]);

  return { videoRef, status, start, stop };
}
