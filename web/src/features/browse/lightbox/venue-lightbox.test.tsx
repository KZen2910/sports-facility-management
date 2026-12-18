// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MOTION_MS } from "@/lib/motion-timing";
import { LIGHTBOX_CONTENT, LIGHTBOX_OVERLAY } from "./lightbox-layout";
import VenueLightbox from "./venue-lightbox";

// TC-1396, 1401, 1403, 1413..1419, 1441, 1442..1445, 1451, 1454, 1455, 1462..1465 (venue-lightbox FE-5).

beforeAll(() => {
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    hasPointerCapture: () => false,
  });
});
afterEach(cleanup);

const makeImages = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    src: `/venues/pickleball-${i + 1}.webp`,
    alt: `Ảnh ${i + 1} của Sân A`,
  }));

type Props = {
  count?: number;
  startIndex?: number;
  alts?: string[];
  onOpenChange?: (o: boolean) => void;
};

/** Bọc có trạng thái mở thật, kèm nút "mở" ngoài khung để kiểm trả focus. */
function Host({ count = 5, startIndex = 0, onOpenChange }: Props) {
  const [open, setOpen] = useState(true);
  const trigger = useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <button type="button" ref={trigger} onClick={() => setOpen(true)}>
        mở khung
      </button>
      <VenueLightbox
        images={makeImages(count)}
        venueName="Sân A"
        open={open}
        startIndex={startIndex}
        onOpenChange={(o) => {
          onOpenChange?.(o);
          setOpen(o);
        }}
        returnFocusTo={trigger}
      />
    </>
  );
}

const counter = () => document.querySelector("[data-counter]")?.textContent;
const dialog = () => screen.getByRole("dialog");
const btn = (name: string) => within(dialog()).getByRole("button", { name });
const zoomOf = () => {
  const el = document.querySelector<HTMLElement>('[data-active="true"] [data-zoom]')!;
  const m = /scale\(([\d.]+)\)/.exec(el.style.transform);
  return m ? Number(m[1]) : 1;
};
const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? dialog(), { key, ...init });

describe("mở và hiển thị", () => {
  it("TC-1396: số thứ tự theo chỉ số mở (aria-hidden)", () => {
    const { unmount } = render(<Host startIndex={0} />);
    expect(counter()).toBe("1 / 5");
    expect(document.querySelector("[data-counter]")?.getAttribute("aria-hidden")).toBe("true");
    unmount();
    render(<Host startIndex={3} />);
    expect(counter()).toBe("4 / 5");
  });

  it("TC-1462: role dialog, tên 'Ảnh cụm sân <tên>', không aria-describedby", () => {
    render(<Host />);
    const d = dialog();
    expect(d.getAttribute("aria-modal")).not.toBe("false");
    expect(screen.getByRole("dialog", { name: "Ảnh cụm sân Sân A" })).toBe(d);
    expect(d.hasAttribute("aria-describedby")).toBe(false);
    expect(d.hasAttribute("data-lightbox")).toBe(true);
  });

  it("TC-1403: tên cụm chứa HTML là văn bản thuần", () => {
    render(
      <VenueLightbox
        images={makeImages(2)}
        venueName={"<img src=x onerror=alert(1)>"}
        open
        startIndex={0}
        onOpenChange={() => undefined}
        returnFocusTo={{ current: null }}
      />,
    );
    expect(dialog().querySelector("img[src=x]")).toBeNull();
    expect(
      screen.getByRole("dialog", { name: "Ảnh cụm sân <img src=x onerror=alert(1)>" }),
    ).toBeTruthy();
  });
});

describe("chuyển ảnh", () => {
  it("TC-1413: 'Ảnh sau' rồi 'Ảnh trước' 2 lần", () => {
    render(<Host startIndex={1} />);
    expect(counter()).toBe("2 / 5");
    fireEvent.click(btn("Ảnh sau"));
    expect(counter()).toBe("3 / 5");
    fireEvent.click(btn("Ảnh trước"));
    fireEvent.click(btn("Ảnh trước"));
    expect(counter()).toBe("1 / 5");
  });

  it("TC-1414: đầu / cuối không lặp vòng; aria-disabled; nút vẫn nhận Tab; không đóng", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<Host startIndex={0} onOpenChange={onOpenChange} />);
    const prev = btn("Ảnh trước");
    expect(prev.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(prev);
    press("ArrowLeft");
    expect(counter()).toBe("1 / 5");
    await user.tab(); // Đóng → Ảnh trước
    expect(document.activeElement).toBe(prev);

    cleanup();
    render(<Host startIndex={4} onOpenChange={onOpenChange} />);
    const next = btn("Ảnh sau");
    expect(next.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(next);
    press("ArrowRight");
    expect(counter()).toBe("5 / 5");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("TC-1415: ← → dùng được ngay; phím có Ctrl / Meta / Alt bị bỏ qua", () => {
    render(<Host startIndex={1} />);
    press("ArrowRight");
    expect(counter()).toBe("3 / 5");
    press("ArrowLeft");
    expect(counter()).toBe("2 / 5");
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const notPrevented = press("ArrowRight", mod);
      expect(notPrevented).toBe(true);
    }
    expect(counter()).toBe("2 / 5");
  });

  it("TC-1401: một ảnh → không số thứ tự, không nút chuyển; ← → không làm gì; đọc 'Ảnh 1 trên 1'", async () => {
    render(<Host count={1} />);
    expect(counter()).toBeUndefined();
    expect(within(dialog()).queryByRole("button", { name: "Ảnh trước" })).toBeNull();
    expect(within(dialog()).queryByRole("button", { name: "Ảnh sau" })).toBeNull();
    press("ArrowRight");
    press("ArrowLeft");
    await waitFor(() =>
      expect(within(dialog()).getByRole("status").textContent).toBe(
        "Ảnh 1 trên 1: Ảnh 1 của Sân A",
      ),
    );
    const user = userEvent.setup();
    const names = [];
    for (let i = 0; i < 3; i++) {
      names.push(document.activeElement?.getAttribute("aria-label"));
      await user.tab();
    }
    expect(names).toEqual(["Đóng", "Thu nhỏ", "Phóng to"]);
  });
});

describe("ảnh lớn", () => {
  it("TC-1416: chỉ slide index ± 1 có img; slide khác ảnh đang xem aria-hidden + inert", () => {
    render(<Host startIndex={2} />);
    const slides = [...document.querySelectorAll("[data-active]")];
    expect(slides).toHaveLength(5);
    expect(slides.map((s) => s.querySelector("img") !== null)).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
    expect(slides.map((s) => s.getAttribute("data-active"))).toEqual([
      "false",
      "false",
      "true",
      "false",
      "false",
    ]);
    slides.forEach((s, i) => {
      expect(s.hasAttribute("inert")).toBe(i !== 2);
      expect(s.getAttribute("aria-hidden") === "true").toBe(i !== 2);
    });
    const img = slides[2].querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("alt")).toBe("Ảnh 3 của Sân A");
    expect(img.getAttribute("sizes")).toBe("100vw");
    expect(img.getAttribute("src")).toContain("q=75");
    expect(img.className).toContain("object-contain");
    expect(img.className).not.toContain("object-cover");
  });

  it("TC-1417: skeleton trong khung 16:10 tới khi load", async () => {
    render(<Host startIndex={0} />);
    const active = document.querySelector('[data-active="true"]') as HTMLElement;
    const frame = active.querySelector("[data-frame]") as HTMLElement;
    expect(frame.className).toContain("aspect-[16/10]");
    const skeleton = () => frame.querySelector('[class*="bg-white/10"]');
    expect(skeleton()).not.toBeNull();
    expect(skeleton()?.className).toContain("motion-safe:animate-pulse");
    fireEvent.load(active.querySelector("img")!);
    await waitFor(() => expect(skeleton()).toBeNull()); // next/image báo load sau decode() (bất đồng bộ)
    expect(counter()).toBe("1 / 5");
  });

  it("TC-1418/1419: lỗi → 'Không tải được ảnh' + 'Thử lại'; Thử lại dựng lại ảnh; lỗi một ảnh không ảnh hưởng ảnh khác", () => {
    render(<Host startIndex={0} />);
    const active = () => document.querySelector('[data-active="true"]') as HTMLElement;
    const first = active().querySelector("img")!;
    fireEvent.error(first);
    expect(within(active() as HTMLElement).getByText("Không tải được ảnh")).toBeTruthy();
    // ảnh kề không bị ảnh hưởng, vẫn chuyển ảnh / đóng được
    const nextSlide = document.querySelectorAll("[data-active]")[1];
    expect(nextSlide.textContent).not.toContain("Không tải được ảnh");
    fireEvent.click(within(active()).getByRole("button", { name: "Thử lại" }));
    const retried = active().querySelector("img")!;
    expect(retried).not.toBe(first);
    expect(active().textContent).not.toContain("Không tải được ảnh");
    fireEvent.error(retried);
    expect(within(active()).getByRole("button", { name: "Thử lại" })).toBeTruthy();
    fireEvent.click(btn("Ảnh sau"));
    expect(counter()).toBe("2 / 5");
  });
});

describe("mở lại", () => {
  it("ảnh lỗi lần trước tự thử lại khi mở lại", async () => {
    render(<Host />);
    fireEvent.error(document.querySelector('[data-active="true"] img')!);
    expect(screen.getByText("Không tải được ảnh")).toBeTruthy();
    press("Escape");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByText("mở khung"));
    expect(screen.queryByText("Không tải được ảnh")).toBeNull();
    expect(document.querySelector('[data-active="true"] img')).not.toBeNull();
  });
});

describe("phóng bằng nút và phím", () => {
  it("TC-1442: + = - _ 0; Ctrl+phím bị bỏ qua", () => {
    render(<Host />);
    press("+");
    expect(zoomOf()).toBe(2);
    press("=");
    expect(zoomOf()).toBe(3);
    press("+");
    expect(zoomOf()).toBe(3);
    press("-");
    expect(zoomOf()).toBe(2);
    press("_");
    expect(zoomOf()).toBe(1);
    press("+");
    press("0");
    expect(zoomOf()).toBe(1);
    press("+", { ctrlKey: true });
    expect(zoomOf()).toBe(1);
  });

  it("TC-1443: nút Phóng to / Thu nhỏ theo bậc, aria-disabled ở 1x và 3x", () => {
    render(<Host />);
    expect(btn("Thu nhỏ").getAttribute("aria-disabled")).toBe("true");
    expect(btn("Phóng to").hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(btn("Phóng to"));
    expect(zoomOf()).toBe(2);
    fireEvent.click(btn("Phóng to"));
    expect(zoomOf()).toBe(3);
    expect(btn("Phóng to").getAttribute("aria-disabled")).toBe("true");
    expect(btn("Thu nhỏ").hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(btn("Phóng to"));
    expect(zoomOf()).toBe(3);
    fireEvent.click(btn("Thu nhỏ"));
    expect(zoomOf()).toBe(2);
  });

  it("TC-1444 / TC-1445a: đang phóng, → chuyển ảnh và ảnh mới ở 1x", async () => {
    render(<Host startIndex={1} />);
    press("+");
    expect(zoomOf()).toBe(2);
    press("ArrowRight");
    expect(counter()).toBe("3 / 5");
    await waitFor(() => expect(zoomOf()).toBe(1));
    expect(btn("Thu nhỏ").getAttribute("aria-disabled")).toBe("true");
  });

  it("TC-1445b/c: đóng rồi mở lại về 1x; resize về 1x", async () => {
    render(<Host />);
    press("+");
    expect(zoomOf()).toBe(2);
    act(() => void window.dispatchEvent(new Event("resize")));
    await waitFor(() => expect(zoomOf()).toBe(1));
    press("+");
    press("Escape");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByText("mở khung"));
    expect(zoomOf()).toBe(1);
  });
});

describe("đóng và focus", () => {
  it("TC-1451: nút Đóng (aria-label, size-11) và Esc đóng ngay, kể cả khi đang 2x; chỉ một nút Đóng", () => {
    const onOpenChange = vi.fn();
    render(<Host onOpenChange={onOpenChange} />);
    expect(within(dialog()).getAllByRole("button", { name: /Đóng/ })).toHaveLength(1);
    expect(btn("Đóng").className).toContain("size-11");
    press("+");
    press("Escape");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("TC-1454: focus đầu ở 'Đóng'; Tab đi vòng 5 nút, không ra ngoài", async () => {
    const user = userEvent.setup();
    render(<Host startIndex={2} />);
    expect(document.activeElement).toBe(btn("Đóng"));
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      seen.push(document.activeElement?.getAttribute("aria-label") ?? "");
      await user.tab();
    }
    expect(seen.slice(0, 5)).toEqual(["Đóng", "Ảnh trước", "Thu nhỏ", "Phóng to", "Ảnh sau"]);
    expect(seen[5]).toBe("Đóng");
    expect(dialog().contains(document.activeElement)).toBe(true);
  });

  it("TC-1455: đóng → focus về nút đã bấm để mở, dù đã chuyển ảnh", async () => {
    render(<Host startIndex={0} />);
    press("ArrowRight");
    press("Escape");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("mở khung")));
  });
});

describe("đọc cho trình đọc màn hình", () => {
  it("TC-1463: câu 'Ảnh x trên N: alt' đúng một lần cho mỗi lần mở / đổi ảnh", async () => {
    render(<Host startIndex={1} />);
    const status = within(dialog()).getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.className).toContain("sr-only");
    const writes: string[] = [];
    new MutationObserver(() => {
      if (status.textContent) writes.push(status.textContent);
    }).observe(status, { childList: true, characterData: true, subtree: true });

    await waitFor(() => expect(status.textContent).toBe("Ảnh 2 trên 5: Ảnh 2 của Sân A"));
    fireEvent.click(btn("Ảnh sau"));
    await waitFor(() => expect(status.textContent).toBe("Ảnh 3 trên 5: Ảnh 3 của Sân A"));
    // chờ thêm vài frame: không có lần đọc lặp
    await new Promise((r) => setTimeout(r, 80));
    press("+"); // render lại không đổi chỉ số
    await new Promise((r) => setTimeout(r, 40));
    expect(writes.filter((w) => w.startsWith("Ảnh 3 trên 5"))).toHaveLength(1);
    expect(writes.filter((w) => w.startsWith("Ảnh 2 trên 5")).length).toBeLessThanOrEqual(1);
  });
});

describe("kiểu dáng và chuyển động", () => {
  it("vòng focus của nút: outline-solid tường minh, không outline-none (Tailwind v4 làm outline-2 thành kiểu none)", () => {
    render(<Host />);
    for (const button of dialog().querySelectorAll("button")) {
      expect(button.className).not.toContain("outline-none");
      expect(button.className).toContain("focus-visible:outline-solid");
      expect(button.className).toContain("focus-visible:outline-white");
    }
  });

  it("TC-1464: giảm chuyển động và thời lượng khớp MOTION_MS", () => {
    for (const cls of [LIGHTBOX_OVERLAY, LIGHTBOX_CONTENT]) {
      expect(cls).toContain("motion-reduce:data-open:animate-none");
      expect(cls).toContain("motion-reduce:data-closed:animate-none");
      expect(cls).toContain(`data-open:duration-${MOTION_MS.lightboxOpen}`);
      expect(cls).toContain(`data-closed:duration-${MOTION_MS.lightboxClose}`);
    }
    render(<Host />);
    const track = document.querySelector("[data-track]") as HTMLElement;
    expect(track.className).toContain("motion-safe:transition-transform");
    expect(track.className).toContain(`motion-safe:duration-[${MOTION_MS.lightboxSlide}ms]`);
    expect(track.className).toContain("motion-reduce:transition-none");
    const zoom = document.querySelector("[data-zoom]") as HTMLElement;
    expect(zoom.className).toContain(`motion-safe:duration-${MOTION_MS.lightboxZoom}`);
    expect(zoom.className).toContain("motion-reduce:transition-none");
  });

  it("TC-1441: Content không cuộn / không chạm-kéo trang (touch-none, overscroll-contain)", () => {
    render(<Host />);
    expect(dialog().className).toContain("touch-none");
    expect(dialog().className).toContain("overscroll-contain");
  });

  it("TC-1465: không trang trí mùa; màu chỉ black / white cố định", () => {
    render(<Host />);
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    expect(dialog().querySelectorAll("[data-season-slot], [data-season-part]")).toHaveLength(0);
    for (const el of [dialog(), overlay, ...dialog().querySelectorAll("*")]) {
      expect([...el.getAttributeNames()].filter((n) => n.startsWith("data-season"))).toEqual([]);
    }
    const html = dialog().outerHTML + overlay.outerHTML;
    for (const token of [
      "bg-background",
      "text-foreground",
      "bg-popover",
      "--ring",
      "--chalk",
      "bg-muted",
      "text-muted",
    ]) {
      expect(html).not.toContain(token);
    }
    expect(overlay.className).toContain("bg-black/95");
    expect(overlay.className).toContain("dark:bg-black/95");
    expect(overlay.className).toContain("z-[100]");
  });
});
