"use client";

import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { SendHorizontal } from "lucide-react";
import { MAX_LENGTH_NOTICE } from "../labels";
import type { SendOutcome } from "../use-thread";

// Ô nhập tin (AC-03.5, BR-09): 1–1.000 ký tự (đếm UTF-16) sau khi bỏ khoảng trắng đầu / cuối; rỗng hoặc
// chỉ khoảng trắng thì khoá nút Gửi. Enter gửi, Shift+Enter xuống dòng, Enter khi đang gõ dấu bằng bộ
// gõ (isComposing) bị bỏ qua. Gửi bị từ chối (429, cuộc đã kết thúc, hết phiên…): nội dung quay lại ô
// nhập và hiện lý do.

export const MAX_MESSAGE_LENGTH = 1000;

type Props = {
  /** Nhãn cho trình đọc màn hình và placeholder: "Nhập tin nhắn" / "Để lại lời nhắn" (ngoài giờ trực). */
  label: string;
  onSend: (text: string) => Promise<SendOutcome>;
  /** Gọi mỗi lần gõ (để báo "đang gõ"). */
  onTyping?: () => void;
  /** Khoá nút Gửi (ví dụ chưa chọn cụm). */
  disabled?: boolean;
  autoFocus?: boolean;
};

export function Composer({ label, onSend, onTyping, disabled = false, autoFocus = false }: Props) {
  const [value, setValue] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const noticeId = useId();
  const errorId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && value.trim().length > 0;
  const atLimit = truncated || value.length >= MAX_MESSAGE_LENGTH;

  const submit = async () => {
    const text = value.trim();
    if (!canSend || text === "") return;
    setValue("");
    setTruncated(false);
    setError(null);
    const outcome = await onSend(text);
    if (!outcome.ok && !outcome.kept) {
      // Giữ nội dung trong ô nhập (AC-03.7); không ghi đè nếu người dùng đã gõ tiếp
      setValue((current) => (current === "" ? text : current));
      setError(outcome.message);
      ref.current?.focus();
    }
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    let next = event.target.value;
    // maxLength đã chặn gõ; dán dài hơn thì trình duyệt cắt, còn nguồn khác (kéo thả, điền tự động)
    // cắt lại ở đây cho chắc
    if (next.length > MAX_MESSAGE_LENGTH) {
      next = next.slice(0, MAX_MESSAGE_LENGTH);
      setTruncated(true);
    } else if (next.length < MAX_MESSAGE_LENGTH) {
      setTruncated(false);
    }
    setValue(next);
    if (next.trim() !== "") onTyping?.();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (event.nativeEvent.isComposing) return;
    void submit();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  return (
    <form onSubmit={onSubmit} className="border-t p-3" noValidate>
      <div className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          {label}
        </label>
        <textarea
          ref={ref}
          id={inputId}
          rows={1}
          value={value}
          maxLength={MAX_MESSAGE_LENGTH}
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="send"
          placeholder={`${label}…`}
          aria-describedby={
            [atLimit ? noticeId : null, error ? errorId : null].filter(Boolean).join(" ") ||
            undefined
          }
          onChange={onChange}
          onKeyDown={onKeyDown}
          className="focus-ring field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-2xl border border-input bg-background px-4 py-2 text-base text-foreground placeholder:text-muted-foreground sm:text-sm"
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Gửi tin nhắn"
          className="focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
        >
          <SendHorizontal className="size-5" aria-hidden="true" />
        </button>
      </div>
      {atLimit ? (
        <p id={noticeId} className="mt-1.5 px-2 text-xs text-red-800 dark:text-red-200">
          {MAX_LENGTH_NOTICE}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 px-2 text-xs text-red-800 dark:text-red-200">
          {error}
        </p>
      ) : null}
    </form>
  );
}
