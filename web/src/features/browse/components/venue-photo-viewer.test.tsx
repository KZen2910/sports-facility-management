// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RefObject } from "react";
import { PhotoButton, VenuePhotoViewer, loadLightbox } from "./venue-photo-viewer";

// TC-1395, TC-1397, TC-1408 (venue-lightbox FE-3): provider + nút ảnh; khung xem giả ghi lại props.

const factory = vi.hoisted(() => ({ loads: 0 }));
const seen = vi.hoisted(
  () =>
    ({ props: [] }) as {
      props: Array<{
        open: boolean;
        startIndex: number;
        returnFocusTo: RefObject<HTMLButtonElement | null>;
      }>;
    },
);

vi.mock("../lightbox/venue-lightbox", () => {
  factory.loads += 1;
  return {
    default: (props: (typeof seen.props)[number]) => {
      seen.props.push(props);
      return <div data-testid="fake-lightbox">{props.open ? "mở" : "đóng"}</div>;
    },
  };
});

afterEach(() => {
  cleanup();
  seen.props.length = 0;
});

const images = Array.from({ length: 5 }, (_, i) => ({ src: `/a${i}.webp`, alt: `Ảnh ${i}` }));

function Sample() {
  return (
    <VenuePhotoViewer images={images} venueName="Sân A">
      {images.map((image, i) => (
        <div key={image.src} className="relative">
          <PhotoButton index={i} label={`Xem ảnh lớn: ${image.alt}`}>
            <span>{image.alt}</span>
          </PhotoButton>
        </div>
      ))}
    </VenuePhotoViewer>
  );
}

describe("VenuePhotoViewer + PhotoButton", () => {
  it("TC-1395: bấm bìa rồi ảnh nhỏ thứ 3 → startIndex 0 và 3, returnFocusTo là nút đã bấm", async () => {
    render(<Sample />);
    expect(screen.queryByTestId("fake-lightbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 0" }));
    await screen.findByTestId("fake-lightbox");
    const first = seen.props.at(-1)!;
    expect(first.open).toBe(true);
    expect(first.startIndex).toBe(0);
    expect(first.returnFocusTo.current).toBe(
      screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 0" }),
    );

    const third = screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 3" });
    fireEvent.click(third);
    await waitFor(() => expect(seen.props.at(-1)!.startIndex).toBe(3));
    expect(seen.props.at(-1)!.returnFocusTo.current).toBe(third);
  });

  it("TC-1397: Enter và Space mở được (hành vi gốc của button)", async () => {
    const user = userEvent.setup();
    render(<Sample />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 0" }));
    await user.keyboard("{Enter}");
    await screen.findByTestId("fake-lightbox");
    expect(seen.props.at(-1)!.startIndex).toBe(0);

    screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 1" }).focus();
    await user.keyboard(" ");
    await waitFor(() => expect(seen.props.at(-1)!.startIndex).toBe(1));
  });

  it("TC-1408: rê chuột / focus / chạm nhiều lần chỉ nạp khung xem một lần; cùng một Promise", async () => {
    render(<Sample />);
    const button = screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 2" });
    fireEvent.pointerEnter(button);
    fireEvent.focus(button);
    fireEvent.touchStart(button);
    fireEvent.pointerEnter(button);
    await loadLightbox();
    expect(factory.loads).toBe(1);
    expect(loadLightbox()).toBe(loadLightbox());
  });

  it("nút có type=button, không z-index / transform (mũ Santa vẫn nằm trên ảnh), vòng focus ::after z-3", () => {
    render(<Sample />);
    const button = screen.getByRole("button", { name: "Xem ảnh lớn: Ảnh 0" });
    expect(button.getAttribute("type")).toBe("button");
    const own = button.className.split(/\s+/).filter((c) => !c.includes(":"));
    expect(own.some((c) => /^-?z-/.test(c) || /^(translate|rotate|scale|transform)/.test(c))).toBe(
      false,
    );
    expect(button.className).toContain("after:z-[3]");
    expect(button.className).toContain("cursor-zoom-in");
  });
});
