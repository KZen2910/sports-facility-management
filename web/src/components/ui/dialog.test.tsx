// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

// TC-1466 (venue-lightbox FE-2): prop overlayClassName gắn vào nền mờ; không truyền thì lớp cũ y nguyên.

afterEach(cleanup);

const overlayOf = () => document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;

function Sample({ overlayClassName }: { overlayClassName?: string }) {
  return (
    <Dialog open>
      <DialogContent overlayClassName={overlayClassName}>
        <DialogTitle>Tiêu đề</DialogTitle>
        <DialogDescription>Mô tả</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

describe("DialogContent overlayClassName", () => {
  it("gắn lớp vào overlay, vẫn giữ lớp mặc định", () => {
    render(<Sample overlayClassName="bg-black/95 z-[100]" />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    const overlay = overlayOf();
    expect(overlay.className).toContain("bg-black/95");
    expect(overlay.className).toContain("z-[100]");
    expect(overlay.className).toContain("fixed");
  });

  it("không truyền: lớp overlay như cũ", () => {
    render(<Sample />);
    const cls = overlayOf().className;
    expect(cls).toContain("bg-black/10");
    expect(cls).toContain("z-50");
    expect(cls).toContain("supports-backdrop-filter:backdrop-blur-xs");
  });
});
