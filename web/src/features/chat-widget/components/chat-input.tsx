"use client";

import { forwardRef, useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { SendHorizontal } from "lucide-react";
import { MAX_INPUT_LENGTH } from "../config";

type Props = {
  onSend: (text: string) => void;
};

/**
 * Ô nhập câu hỏi (BR-08): tối đa 200 ký tự (maxLength cắt cả khi dán), rỗng hoặc chỉ khoảng trắng thì
 * khoá nút Gửi và Enter không gửi. Enter bị bỏ qua khi đang gõ dấu bằng bộ gõ (isComposing).
 */
export const ChatInput = forwardRef<HTMLInputElement, Props>(function ChatInput({ onSend }, ref) {
  const [value, setValue] = useState("");
  const inputId = useId();
  const noticeId = useId();
  const canSend = value.trim().length > 0;
  const atLimit = value.length >= MAX_INPUT_LENGTH;

  const submit = () => {
    if (!canSend) return;
    onSend(value.trim());
    setValue("");
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (event.nativeEvent.isComposing) return;
    submit();
  };

  return (
    <form onSubmit={onSubmit} className="border-t p-3" noValidate>
      <div className="flex items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          Nhập câu hỏi cho Rái Cá
        </label>
        <input
          ref={ref}
          id={inputId}
          type="text"
          value={value}
          maxLength={MAX_INPUT_LENGTH}
          autoComplete="off"
          enterKeyHint="send"
          placeholder="Nhập câu hỏi…"
          aria-describedby={atLimit ? noticeId : undefined}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          className="focus-ring h-10 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-base text-foreground placeholder:text-muted-foreground sm:text-sm"
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Gửi câu hỏi"
          className="focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
        >
          <SendHorizontal className="size-5" aria-hidden="true" />
        </button>
      </div>
      {atLimit ? (
        <p id={noticeId} className="mt-1.5 px-2 text-xs text-destructive">
          Tối đa {MAX_INPUT_LENGTH} ký tự
        </p>
      ) : null}
    </form>
  );
});
