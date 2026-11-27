// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { venueImageAlt, type VenueImages } from "@/lib/venue-images";
import { VenueImagePicker } from "./venue-image-picker";

// Bộ chọn ảnh cụm sân (ui-polish 1b): chọn / bỏ chọn, giới hạn 4, ảnh bìa không vào bộ ảnh,
// trạng thái đã chọn có chữ (không chỉ màu), input gốc có tên đọc được.

afterEach(cleanup);

function Harness({
  initial,
  onChange,
}: {
  initial: VenueImages;
  onChange?: (value: VenueImages) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <VenueImagePicker
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const coverGroup = () => screen.getByRole("group", { name: "Ảnh bìa" });
const galleryGroup = () => screen.getByRole("group", { name: "Bộ ảnh (không bắt buộc)" });
const coverRadio = (key: string) =>
  within(coverGroup()).getByRole("radio", {
    name: new RegExp(venueImageAlt(key)),
  }) as HTMLInputElement;
const galleryBox = (key: string) =>
  within(galleryGroup()).getByRole("checkbox", {
    name: new RegExp(venueImageAlt(key)),
  }) as HTMLInputElement;

describe("VenueImagePicker", () => {
  it("15 ảnh + 'Không dùng ảnh bìa' là radio cùng nhóm; 15 checkbox bộ ảnh; mặc định không ảnh bìa", () => {
    render(<Harness initial={{ coverImage: null, gallery: [] }} />);
    const radios = within(coverGroup()).getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(16);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(
      (within(coverGroup()).getByRole("radio", { name: /Không dùng ảnh bìa/ }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(within(galleryGroup()).getAllByRole("checkbox")).toHaveLength(15);
    expect(screen.getByText(/Đã chọn 0\/4 ảnh/)).toBeTruthy();
  });

  it("chọn ảnh bìa: radio được chọn, có chữ 'Ảnh bìa', ô bộ ảnh tương ứng bị khoá kèm lý do", () => {
    const onChange = vi.fn();
    render(<Harness initial={{ coverImage: null, gallery: [] }} onChange={onChange} />);
    fireEvent.click(coverRadio("football-2"));
    expect(onChange).toHaveBeenLastCalledWith({ coverImage: "football-2", gallery: [] });
    expect(coverRadio("football-2").checked).toBe(true);
    expect(coverRadio("football-2").closest("label")?.textContent).toContain("Ảnh bìa");
    const box = galleryBox("football-2");
    expect(box.disabled).toBe(true);
    expect(box.closest("label")?.textContent).toContain("Đang là ảnh bìa");
  });

  it("chọn / bỏ chọn ảnh bộ ảnh, có chữ 'Đã chọn' và bộ đếm", () => {
    const onChange = vi.fn();
    render(<Harness initial={{ coverImage: null, gallery: [] }} onChange={onChange} />);
    fireEvent.click(galleryBox("badminton-1"));
    expect(galleryBox("badminton-1").checked).toBe(true);
    expect(galleryBox("badminton-1").closest("label")?.textContent).toContain("Đã chọn");
    expect(screen.getByText(/Đã chọn 1\/4 ảnh/)).toBeTruthy();
    fireEvent.click(galleryBox("badminton-1"));
    expect(galleryBox("badminton-1").checked).toBe(false);
    expect(onChange).toHaveBeenLastCalledWith({ coverImage: null, gallery: [] });
  });

  it("đủ 4 ảnh: ảnh chưa chọn bị khoá, có câu hướng dẫn; bỏ một ảnh thì mở lại", () => {
    render(
      <Harness
        initial={{
          coverImage: null,
          gallery: ["football-1", "football-2", "football-3", "football-4"],
        }}
      />,
    );
    expect(screen.getByText(/Đã chọn 4\/4 ảnh/).textContent).toContain(
      "Bỏ chọn một ảnh để chọn ảnh khác",
    );
    expect(galleryBox("football-5").disabled).toBe(true);
    expect(galleryBox("football-1").disabled).toBe(false);
    fireEvent.click(galleryBox("football-1"));
    expect(galleryBox("football-5").disabled).toBe(false);
  });

  it("chọn làm ảnh bìa một ảnh đang trong bộ ảnh → ảnh đó rời bộ ảnh", () => {
    const onChange = vi.fn();
    render(
      <Harness
        initial={{ coverImage: null, gallery: ["pickleball-1", "pickleball-2"] }}
        onChange={onChange}
      />,
    );
    fireEvent.click(coverRadio("pickleball-1"));
    expect(onChange).toHaveBeenLastCalledWith({
      coverImage: "pickleball-1",
      gallery: ["pickleball-2"],
    });
    expect(galleryBox("pickleball-1").checked).toBe(false);
    expect(screen.getByText(/Đã chọn 1\/4 ảnh/)).toBeTruthy();
  });

  it("lỗi hiện dưới đúng nhóm, nhóm có aria-invalid", () => {
    render(
      <VenueImagePicker
        value={{ coverImage: null, gallery: [] }}
        onChange={() => {}}
        galleryError={{ message: "Bộ ảnh tối đa 4 ảnh" }}
      />,
    );
    expect(within(galleryGroup()).getByRole("alert").textContent).toBe("Bộ ảnh tối đa 4 ảnh");
    expect(galleryGroup().getAttribute("aria-invalid")).toBe("true");
    expect(coverGroup().getAttribute("aria-invalid")).toBeNull();
  });
});
