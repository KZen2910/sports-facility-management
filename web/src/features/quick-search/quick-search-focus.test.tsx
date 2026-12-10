// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandDialog } from "@/components/ui/command";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import { HEADER_ACTIONS_ID, QuickSearchRoot } from "./quick-search-root";

// ux-power AC-01.1 (a11y): Esc đóng khung và trả focus về chỗ cũ. Dùng Dialog Radix THẬT (chỉ thay phần
// ruột) vì lỗi nằm ở chỗ Radix chỉ trả focus về DialogTrigger, mà khung không có trigger.

vi.mock("./quick-search-dialog", () => ({
  default: ({
    open,
    onOpenChange,
    onCloseAutoFocus,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCloseAutoFocus?: (event: Event) => void;
  }) => (
    <CommandDialog open={open} onOpenChange={onOpenChange} onCloseAutoFocus={onCloseAutoFocus}>
      <input aria-label="Ô tìm" />
    </CommandDialog>
  ),
}));

function setup() {
  const slot = document.createElement("div");
  slot.id = HEADER_ACTIONS_ID;
  document.body.append(slot);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(ME_QUERY_KEY, {
    id: 7,
    name: "Quản lý",
    email: "a@example.com",
    phone: null,
    role: "ADMIN",
  });
  render(
    <>
      <input aria-label="Ô ngoài" />
      <QueryClientProvider client={client}>
        <QuickSearchRoot />
      </QueryClientProvider>
    </>,
  );
}

const ctrlK = () =>
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }),
    );
  });

beforeEach(() => vi.stubGlobal("navigator", { ...navigator, platform: "Win32" }));
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("QuickSearch trả focus khi đóng", () => {
  it("mở bằng nút kính lúp, Esc: focus về nút", async () => {
    setup();
    const button = screen.getByRole("button", { name: "Tìm nhanh" });
    button.focus();
    fireEvent.click(button);
    await screen.findByRole("dialog");
    fireEvent.keyDown(screen.getByLabelText("Ô tìm"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it("nút chưa nhận focus lúc bấm (Safari): vẫn về nút", async () => {
    setup();
    const button = screen.getByRole("button", { name: "Tìm nhanh" });
    fireEvent.click(button);
    await screen.findByRole("dialog");
    fireEvent.keyDown(screen.getByLabelText("Ô tìm"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it("mở bằng Ctrl+K từ một ô đang focus, Esc: focus về đúng ô đó", async () => {
    setup();
    const outside = screen.getByLabelText("Ô ngoài");
    outside.focus();
    ctrlK();
    await screen.findByRole("dialog");
    fireEvent.keyDown(screen.getByLabelText("Ô tìm"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(outside);
  });

  it("Ctrl+K bật rồi tắt: focus về chỗ cũ", async () => {
    setup();
    const outside = screen.getByLabelText("Ô ngoài");
    outside.focus();
    ctrlK();
    await screen.findByRole("dialog");
    ctrlK();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(outside);
  });
});
