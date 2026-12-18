// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoButton, VenuePhotoViewer } from "./venue-photo-viewer";

// venue-lightbox: lớp nền đen khi chunk chưa về phải huỷ được (Esc / bấm), không thành bẫy.
// Giả chunk không bao giờ về bằng factory không resolve.
vi.mock("../lightbox/venue-lightbox", () => new Promise(() => undefined));

afterEach(cleanup);

function Sample() {
  return (
    <VenuePhotoViewer images={[{ src: "/a.webp", alt: "A" }]} venueName="Sân A">
      <div className="relative">
        <PhotoButton index={0} label="Xem ảnh lớn: A">
          <span>A</span>
        </PhotoButton>
      </div>
    </VenuePhotoViewer>
  );
}

describe("LightboxLoading", () => {
  it("hiện ngay khi bấm; Esc huỷ", async () => {
    render(<Sample />);
    fireEvent.click(screen.getByRole("button", { name: "Xem ảnh lớn: A" }));
    await vi.waitFor(() =>
      expect(document.querySelector("[data-lightbox-loading]")).not.toBeNull(),
    );
    fireEvent.keyDown(window, { key: "Escape" });
    await vi.waitFor(() => expect(document.querySelector("[data-lightbox-loading]")).toBeNull());
  });

  it("bấm vào lớp nền huỷ", async () => {
    render(<Sample />);
    fireEvent.click(screen.getByRole("button", { name: "Xem ảnh lớn: A" }));
    await vi.waitFor(() =>
      expect(document.querySelector("[data-lightbox-loading]")).not.toBeNull(),
    );
    fireEvent.click(document.querySelector("[data-lightbox-loading]")!);
    await vi.waitFor(() => expect(document.querySelector("[data-lightbox-loading]")).toBeNull());
  });
});
