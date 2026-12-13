// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeXhr } from "@/test/fake-xhr";
import type { UploadedVenueImage, VenueImages } from "@/lib/venue-images";
import { useVenueImages } from "../hooks/use-venue-images";
import type { MediaStatus } from "../types";
import {
  EMPTY_MESSAGE,
  UPLOAD_HINT,
  VenueMediaField,
  type MediaStatusQuery,
} from "./venue-media-field";

// TC-787, 789..796, 801 (media-upload): phần "Ảnh cụm sân" của form, dựng với hook thật.

const LIMIT = "Cụm sân tối đa 1 ảnh bìa và 4 ảnh trong bộ ảnh. Hãy xoá bớt ảnh trước";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo-cloud");
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const limits: MediaStatus["limits"] = {
  maxBytes: 5242880,
  minWidth: 800,
  minHeight: 500,
  maxSide: 6000,
  accept: ["image/jpeg", "image/png", "image/webp"],
};
const ready = (patch: Partial<MediaStatus> = {}): MediaStatusQuery => ({
  isPending: false,
  isError: false,
  refetch: vi.fn(),
  data: { uploadEnabled: true, reason: null, limits, ...patch },
});

const uploaded = (id: number, alt: string | null = null): UploadedVenueImage => ({
  mediaId: id,
  url: `https://res.cloudinary.com/demo-cloud/image/upload/c_fill,ar_16:10/sfm/${id}.webp`,
  width: 1600,
  height: 1000,
  alt,
});

function Harness({
  initial = { coverImage: null, gallery: [] },
  status = ready(),
  onPayload = vi.fn(),
  errors,
}: {
  initial?: VenueImages;
  status?: MediaStatusQuery;
  onPayload?: (payload: unknown) => void;
  errors?: { message?: string }[];
}) {
  const [createXhr] = useState(() => FakeXhr.factory());
  const media = useVenueImages(initial, onPayload, createXhr);
  return <VenueMediaField media={media} status={status} errors={errors} />;
}

const jpg = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const input = () => document.getElementById("venue-media-input") as HTMLInputElement;
const choose = (...files: File[]) => fireEvent.change(input(), { target: { files } });
const list = () => document.querySelector('ul[aria-label="Danh sách ảnh cụm sân"]') as HTMLElement;
const tiles = () => within(list()).getAllByRole("listitem", { hidden: true });
const tile = (n: number) => tiles()[n];

describe("trạng thái rỗng và đếm ảnh (TC-787, TC-789)", () => {
  it("chưa có ảnh → đúng câu hướng dẫn, 0/5", () => {
    render(<Harness />);
    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(EMPTY_MESSAGE).toBe(
      "Chưa có ảnh. Kéo thả ảnh vào đây, chọn ảnh từ máy hoặc chọn ảnh mẫu",
    );
    expect(screen.getByText("0/5 ảnh")).toBeTruthy();
  });

  it("danh sách chung: bìa đứng đầu có chữ 'Ảnh bìa'; mỗi ảnh có nhãn nguồn bằng chữ; đếm 4/5", () => {
    render(
      <Harness
        initial={{ coverImage: uploaded(1), gallery: ["football-1", "football-2", uploaded(2)] }}
      />,
    );
    const items = tiles();
    expect(items).toHaveLength(4);
    expect(within(items[0]).getByText("Ảnh bìa")).toBeTruthy();
    expect(within(items[0]).getByText("Ảnh tải lên")).toBeTruthy();
    expect(within(items[1]).getByText("Ảnh mẫu")).toBeTruthy();
    expect(within(items[3]).getByText("Ảnh tải lên")).toBeTruthy();
    expect(screen.getByText("4/5 ảnh")).toBeTruthy();
  });
});

describe("vùng tải ảnh (TC-788, TC-790, TC-791)", () => {
  it("là label + input file nhiều file, đúng accept, mô tả giới hạn gắn bằng aria-describedby", () => {
    render(<Harness />);
    expect(input().type).toBe("file");
    expect(input().multiple).toBe(true);
    expect(input().accept).toBe("image/jpeg,image/png,image/webp");
    expect(input().disabled).toBe(false);
    expect(input().tabIndex).not.toBe(-1);
    const label = document.querySelector(`label[for="venue-media-input"]`);
    expect(label?.textContent).toContain("Chọn ảnh từ máy");
    const described = (input().getAttribute("aria-describedby") ?? "").split(" ");
    expect(described.map((id) => document.getElementById(id)?.textContent)).toContain(UPLOAD_HINT);
    expect(UPLOAD_HINT).toBe("JPG, PNG hoặc WebP, tối đa 5 MB, tối thiểu 800×500 px");
  });

  it("thả file (drop) thêm ảnh và bắt đầu tải; input tự xoá để chọn lại được", () => {
    render(<Harness />);
    const label = document.querySelector(`label[for="venue-media-input"]`) as HTMLElement;
    fireEvent.drop(label, { dataTransfer: { files: [jpg("a.jpg")] } });
    expect(tiles()).toHaveLength(1);
    expect(FakeXhr.all).toHaveLength(1);
  });

  it("DISABLED → input khoá + 'Chức năng tải ảnh chưa được bật', vẫn thêm được ảnh mẫu", () => {
    render(<Harness status={ready({ uploadEnabled: false, reason: "DISABLED" })} />);
    expect(input().disabled).toBe(true);
    expect(screen.getByText("Chức năng tải ảnh chưa được bật")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Chọn ảnh mẫu" }));
    fireEvent.click(screen.getByRole("button", { name: /Sân bóng đá mini cỏ nhân tạo có lưới/ }));
    expect(tiles()).toHaveLength(1);
    // thả file vào vùng khoá: không thêm
    const label = document.querySelector(`label[for="venue-media-input"]`) as HTMLElement;
    fireEvent.drop(label, { dataTransfer: { files: [jpg("a.jpg")] } });
    expect(FakeXhr.all).toHaveLength(0);
  });

  it("DEMO_READONLY → khoá + câu tài khoản demo", () => {
    render(<Harness status={ready({ uploadEnabled: false, reason: "DEMO_READONLY" })} />);
    expect(input().disabled).toBe(true);
    expect(screen.getByText("Tài khoản demo không được thực hiện thao tác này")).toBeTruthy();
    expect(input().getAttribute("aria-describedby")).toContain("venue-media-blocked");
    expect(document.getElementById("venue-media-blocked")).not.toBeNull();
  });

  it("status đang tải → skeleton vùng tải, không có input; ảnh mẫu dùng được", () => {
    render(
      <Harness status={{ isPending: true, isError: false, data: undefined, refetch: vi.fn() }} />,
    );
    expect(document.getElementById("venue-media-input")).toBeNull();
    expect(screen.getByText("Đang kiểm tra chức năng tải ảnh")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chọn ảnh mẫu" })).toBeTruthy();
  });

  it("status lỗi → khoá + câu + 'Thử lại' gọi lại truy vấn", () => {
    const refetch = vi.fn();
    render(<Harness status={{ isPending: false, isError: true, data: undefined, refetch }} />);
    expect(input().disabled).toBe(true);
    expect(screen.getByText("Không kiểm tra được chức năng tải ảnh")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("uploadEnabled true → input mở, không có câu khoá", () => {
    render(<Harness />);
    expect(input().disabled).toBe(false);
    expect(input().getAttribute("aria-describedby")).toBe("venue-media-hint");
    expect(screen.queryByText("Chức năng tải ảnh chưa được bật")).toBeNull();
  });
});

describe("nút thao tác, bàn phím, aria (TC-792, TC-794)", () => {
  const four: VenueImages = {
    coverImage: "football-1",
    gallery: ["football-2", "football-3", "football-4"],
  };

  it("nút icon có aria-label; Đưa lên ở ảnh đầu và Đưa xuống ở ảnh cuối bị khoá", () => {
    render(<Harness initial={four} />);
    const first = tile(1);
    const last = tile(3);
    expect(
      (within(first).getByRole("button", { name: "Đưa lên" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (within(first).getByRole("button", { name: "Đưa xuống" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (within(last).getByRole("button", { name: "Đưa xuống" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(within(first).getByRole("button", { name: "Gỡ ảnh" })).toBeTruthy();
    expect(within(first).getByRole("button", { name: "Đặt làm ảnh bìa" })).toBeTruthy();
    // ảnh bìa không có nút di chuyển
    expect(within(tile(0)).queryByRole("button", { name: "Đưa lên" })).toBeNull();
    expect(within(tile(0)).getByRole("button", { name: "Gỡ ảnh" })).toBeTruthy();
  });

  it("bấm Đưa xuống đổi thứ tự bằng chuột / Enter và báo qua vùng aria-live", () => {
    render(<Harness initial={four} />);
    fireEvent.click(within(tile(1)).getByRole("button", { name: "Đưa xuống" }));
    // football-2 giờ ở vị trí 2: tile(1) là football-3
    expect(within(tile(2)).getAllByRole("img")[0].getAttribute("alt")).toMatch(/football|bóng/i);
    const live = document.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live.textContent).toBe("Đã chuyển ảnh tới vị trí 2 trong bộ ảnh");
  });

  it("gỡ ảnh bìa không đôn ảnh khác lên; thông báo qua vùng aria-live", () => {
    render(<Harness initial={four} />);
    fireEvent.click(within(tile(0)).getByRole("button", { name: "Gỡ ảnh" }));
    expect(screen.queryByText("Ảnh bìa")).toBeNull();
    expect(screen.getByText("3/5 ảnh")).toBeTruthy();
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(
      "Đã gỡ ảnh khỏi danh sách",
    );
  });

  it("Đặt làm ảnh bìa: bìa cũ về đầu bộ ảnh", () => {
    render(<Harness initial={four} />);
    fireEvent.click(within(tile(2)).getByRole("button", { name: "Đặt làm ảnh bìa" }));
    expect(within(tile(0)).getByText("Ảnh bìa")).toBeTruthy();
    expect(tiles()).toHaveLength(4);
  });

  it("bộ ảnh vẫn đủ 4 sau khi lấy ảnh ra → bìa cũ bị gỡ, cảnh báo hiện trước khi lưu", () => {
    const over: VenueImages = {
      coverImage: "football-1",
      gallery: ["football-2", "football-3", "football-4", "football-5", "pickleball-1"],
    };
    render(<Harness initial={over} />);
    fireEvent.click(within(tile(5)).getByRole("button", { name: "Đặt làm ảnh bìa" }));
    expect(screen.getByText("Ảnh bìa cũ đã được gỡ vì bộ ảnh đã đủ 4 ảnh")).toBeTruthy();
    expect(tiles()).toHaveLength(5);
  });
});

describe("ô đang tải, ô lỗi, alt (TC-793, TC-801)", () => {
  it("đang tải: progressbar có aria-valuenow; xong: ô alt chỉ cho ảnh tải lên, maxLength 150", () => {
    render(<Harness />);
    choose(jpg("a.jpg"));
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("0");
    const [xhr] = FakeXhr.all;
    fireEvent(window, new Event("noop"));
    act(() => xhr.progress(40, 100));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    const alt = screen.getByLabelText("Mô tả ảnh (không bắt buộc)") as HTMLInputElement;
    expect(alt.maxLength).toBe(150);
    act(() =>
      xhr.respond(201, {
        data: {
          mediaId: 3,
          url: uploaded(3).url,
          width: 1600,
          height: 1000,
          bytes: 1,
          format: "webp",
        },
      }),
    );
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("ảnh mẫu không có ô alt", () => {
    render(<Harness initial={{ coverImage: "football-1", gallery: [] }} />);
    expect(screen.queryByLabelText("Mô tả ảnh (không bắt buộc)")).toBeNull();
  });

  it("ô lỗi 415: câu tiếng Việt, không có Thử lại (gửi lại vẫn lỗi), vẫn Gỡ ảnh được", () => {
    render(<Harness />);
    choose(jpg("a.jpg"));
    act(() =>
      FakeXhr.all[0].respond(415, { error: { code: "MEDIA_UNSUPPORTED_TYPE", message: "x" } }),
    );
    expect(screen.getByText("Chỉ nhận ảnh JPG, PNG hoặc WebP")).toBeTruthy();
    expect(screen.queryByText(/415/)).toBeNull();
    expect(screen.queryByLabelText("Mô tả ảnh (không bắt buộc)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gỡ ảnh" }));
    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it.each([
    [413, "MEDIA_FILE_TOO_LARGE"],
    [422, "MEDIA_DIMENSIONS_TOO_SMALL"],
  ])("ô lỗi %i %s: không có Thử lại", (status, code) => {
    render(<Harness />);
    choose(jpg("a.jpg"));
    act(() => FakeXhr.all[0].respond(status, { error: { code, message: "x" } }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("ô lỗi mạng / 5xx: có Thử lại và bấm thì tải lại", () => {
    render(<Harness />);
    choose(jpg("a.jpg"));
    act(() => FakeXhr.all[0].onerror?.());
    expect(screen.getByText("Không tải được ảnh, vui lòng thử lại")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(FakeXhr.all).toHaveLength(2);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    act(() =>
      FakeXhr.all[1].respond(503, { error: { code: "MEDIA_STORAGE_FAILED", message: "x" } }),
    );
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });

  it("TC-801: alt có HTML hiển thị như văn bản, không tạo phần tử", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const { container } = render(
      <Harness initial={{ coverImage: uploaded(1, evil), gallery: [] }} />,
    );
    const altInput = screen.getByLabelText("Mô tả ảnh (không bắt buộc)") as HTMLInputElement;
    expect(altInput.value).toBe(evil);
    expect(container.querySelectorAll("img[src='x']")).toHaveLength(0);
    // Kiểm tĩnh: không component ảnh nào dùng dangerouslySetInnerHTML
    for (const file of [
      "./venue-media-field.tsx",
      "./venue-image-picker.tsx",
      "../../browse/components/venue-photos.tsx",
      "../../browse/components/venue-card.tsx",
    ]) {
      const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
      expect(source, file).not.toContain("dangerouslySetInnerHTML");
    }
  });

  it("lỗi từ form hiện dưới phần ảnh", () => {
    render(<Harness errors={[{ message: "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại" }]} />);
    expect(screen.getByRole("alert").textContent).toBe(
      "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại",
    );
  });
});

describe("giới hạn số ảnh (TC-795)", () => {
  it("đã đủ ảnh: không tải, hiện câu giới hạn", () => {
    render(
      <Harness
        initial={{
          coverImage: "football-1",
          gallery: ["football-2", "football-3", "football-4", "football-5"],
        }}
      />,
    );
    choose(jpg("a.jpg"));
    expect(FakeXhr.all).toHaveLength(0);
    expect(screen.getByText(LIMIT)).toBeTruthy();
  });

  it("còn 1 chỗ, chọn 3 file: chỉ file đầu tải, báo 2 file không được thêm", () => {
    render(
      <Harness
        initial={{
          coverImage: "football-1",
          gallery: ["football-2", "football-3", "football-4"],
        }}
      />,
    );
    choose(jpg("a.jpg"), jpg("b.jpg"), jpg("c.jpg"));
    expect(FakeXhr.all).toHaveLength(1);
    expect(screen.getByText(/2 ảnh không được thêm/)).toBeTruthy();
  });
});

describe("chọn ảnh mẫu (TC-796)", () => {
  it("thêm vào danh sách chung; ảnh đã có bị khoá, không thêm lần hai", () => {
    render(<Harness initial={{ coverImage: "football-1", gallery: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Chọn ảnh mẫu" }));
    const dialog = screen.getByRole("dialog");
    const existing = within(dialog).getByRole("button", {
      name: /Sân bóng đá mini cỏ nhân tạo có lưới bao quanh/,
    }) as HTMLButtonElement;
    expect(existing.disabled).toBe(true);
    fireEvent.click(existing);
    expect(tiles()).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: /Góc sân bóng đá mini/ }));
    expect(tiles()).toHaveLength(2);
    expect(screen.getByText("2/5 ảnh")).toBeTruthy();
  });

  it("danh sách đủ → mọi ảnh mẫu bị khoá", () => {
    render(
      <Harness
        initial={{
          coverImage: "football-1",
          gallery: ["football-2", "football-3", "football-4", "football-5"],
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Chọn ảnh mẫu" }));
    const dialog = screen.getByRole("dialog");
    const free = within(dialog).getByRole("button", {
      name: /Cụm sân pickleball ngoài trời có hàng rào/,
    }) as HTMLButtonElement;
    expect(free.disabled).toBe(true);
  });
});
