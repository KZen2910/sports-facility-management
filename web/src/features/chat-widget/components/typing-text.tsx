"use client";

import { useEffect, useRef, useState } from "react";
import { TYPING_CHARS_PER_SECOND } from "../config";
import { mouthForChar } from "../mascot/expression";
import type { MascotLive } from "../mascot/types";

type Props = {
  text: string;
  /** false: hiện đủ ngay (tin cũ, reduced-motion, hoặc người dùng đã bấm để hiện hết). */
  animate: boolean;
  liveRef: { current: MascotLive };
  /** Gọi một lần khi hết chữ. */
  onDone: () => void;
};

const TICK_MS = 1000 / TYPING_CHARS_PER_SECOND;

/**
 * Chữ trả lời hiện dần ~40 ký tự / giây (BR-04). Phần chưa hiện vẫn chiếm chỗ (invisible) nên bong
 * bóng không đổi kích thước khi chữ chạy. Mỗi ký tự mới ghi độ mở miệng vào liveRef (linh vật mấp máy
 * không cần React render lại). Hết chữ hoặc gỡ component thì miệng khép lại.
 */
export function TypingText({ text, animate, liveRef, onDone }: Props) {
  const [count, setCount] = useState(animate ? 0 : text.length);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (!animate) return;
    const live = liveRef.current;
    let shown = 0;
    const id = setInterval(() => {
      shown += 1;
      live.talk = mouthForChar(text[shown - 1] ?? "");
      setCount(shown);
      if (shown >= text.length) {
        clearInterval(id);
        live.talk = 0;
        done.current();
      }
    }, TICK_MS);
    return () => {
      clearInterval(id);
      live.talk = 0;
    };
  }, [animate, text, liveRef]);

  const visible = animate ? count : text.length;
  return (
    <>
      <span>{text.slice(0, visible)}</span>
      {visible < text.length ? <span className="invisible">{text.slice(visible)}</span> : null}
    </>
  );
}
