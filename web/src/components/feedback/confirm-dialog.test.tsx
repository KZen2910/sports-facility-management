// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmDialog } from "./confirm-dialog";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Mở
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Xác nhận?"
        description="Mô tả"
        confirmLabel="Đồng ý"
        onConfirm={() => setOpen(false)}
      />
    </>
  );
}

afterEach(cleanup);

describe("ConfirmDialog", () => {
  it("Esc đóng hộp thoại và trả focus về nút đã mở (không có Trigger)", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Mở" });
    opener.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
