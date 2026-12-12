// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeXhr } from "@/test/fake-xhr";
import type { VenueDetail } from "../types";
import { VenueForm } from "./venue-form";

// Form cụm sân + ảnh (ui-polish 1b, media-upload): gửi coverImage / gallery; ảnh đang tải khoá nút Lưu;
// 400 của API hiện tiếng Việt dưới phần ảnh (kể cả lỗi từng ảnh `gallery.<i>`); Huỷ thay đổi.
// TC-797, TC-798, TC-799, TC-800.

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const fetchMock = vi.fn<typeof fetch>();
let mediaStatus: unknown;
let saveResponse: () => Response;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const LIMITS = {
  maxBytes: 5242880,
  minWidth: 800,
  minHeight: 500,
  maxSide: 6000,
  accept: ["image/jpeg", "image/png", "image/webp"],
};

beforeEach(() => {
  fetchMock.mockReset();
  mediaStatus = { uploadEnabled: true, reason: null, limits: LIMITS };
  fetchMock.mockImplementation(async (url) =>
    String(url).includes("/api/admin/media/status")
      ? json(200, { data: mediaStatus })
      : saveResponse(),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  FakeXhr.all = [];
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const venue: VenueDetail = {
  id: 3,
  name: "Sân bóng Hoà Bình",
  slug: "san-bong-hoa-binh",
  address: "12 Đường Mẫu, Quận 3",
  description: null,
  openTime: "06:00",
  closeTime: "23:00",
  isActive: true,
  upcomingBookingCount: 0,
  courts: [],
  coverImage: "football-1",
  gallery: ["football-2"],
};

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <VenueForm venue={venue} />
    </QueryClientProvider>,
  );
}

const photoList = () =>
  document.querySelector('ul[aria-label="Danh sách ảnh cụm sân"]') as HTMLElement;
const photoTiles = () => within(photoList()).getAllByRole("listitem");
const fileInput = async () => {
  // Chờ truy vấn media/status xong thì input mới có (đang tải: skeleton)
  await waitFor(() => expect(document.getElementById("venue-media-input")).not.toBeNull());
  return document.getElementById("venue-media-input") as HTMLInputElement;
};
const saveButton = () =>
  screen.getByRole("button", { name: /^(Lưu|Đang lưu)/ }) as HTMLButtonElement;
const saveCalls = () =>
  fetchMock.mock.calls.filter(([url]) => !String(url).includes("/media/status"));
const jpg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

describe("VenueForm – ảnh cụm sân", () => {
  it("hiện ảnh đang lưu; đổi ảnh rồi Lưu → PUT gửi coverImage và gallery theo thứ tự trên màn hình", async () => {
    saveResponse = () =>
      json(200, { data: { ...venue, coverImage: "football-2", gallery: ["football-1"] } });
    setup();
    expect(photoTiles()).toHaveLength(2);
    expect(within(photoTiles()[0]).getByText("Ảnh bìa")).toBeTruthy();

    // Đặt ảnh trong bộ ảnh làm bìa → bìa cũ về đầu bộ ảnh
    fireEvent.click(within(photoTiles()[1]).getByRole("button", { name: "Đặt làm ảnh bìa" }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(saveCalls()).toHaveLength(1));
    const [url, init] = saveCalls()[0];
    expect(String(url)).toContain("/api/admin/venues/3");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      coverImage: "football-2",
      gallery: ["football-1"],
    });
  }, 20_000);

  it("TC-797: còn ảnh đang tải → nút Lưu khoá + câu 'Đang tải ảnh, vui lòng chờ'; tải xong thì mở", async () => {
    setup();
    fireEvent.change(await fileInput(), { target: { files: [jpg("a.jpg")] } });
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByText("Đang tải ảnh, vui lòng chờ")).toBeTruthy();
    // sửa một ô khác để form "đã sửa"
    fireEvent.change(screen.getByLabelText("Địa chỉ"), {
      target: { value: "99 Đường Khác, Quận 1" },
    });
    fireEvent.click(saveButton());
    expect(saveCalls()).toHaveLength(0);

    act(() =>
      FakeXhr.all[0].respond(201, {
        data: {
          mediaId: 55,
          url: "https://res.cloudinary.com/demo/image/upload/x.webp",
          width: 1600,
          height: 1000,
          bytes: 9,
          format: "webp",
        },
      }),
    );
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    expect(screen.queryByText("Đang tải ảnh, vui lòng chờ")).toBeNull();

    saveResponse = () => json(200, { data: venue });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveCalls()).toHaveLength(1));
    expect(JSON.parse(String(saveCalls()[0][1]?.body))).toMatchObject({
      coverImage: "football-1",
      gallery: ["football-2", { mediaId: 55, alt: null }],
    });
  }, 20_000);

  it("TC-797/TC-800: ảnh lỗi chưa xoá không được gửi; giá trị các ô khác và ảnh khác không mất", async () => {
    saveResponse = () => json(200, { data: venue });
    setup();
    fireEvent.change(screen.getByLabelText("Tên cụm sân"), { target: { value: "Tên mới sửa" } });
    fireEvent.change(await fileInput(), { target: { files: [jpg("bad.jpg")] } });
    act(() =>
      FakeXhr.all[0].respond(415, { error: { code: "MEDIA_UNSUPPORTED_TYPE", message: "x" } }),
    );
    expect(screen.getByText("Chỉ nhận ảnh JPG, PNG hoặc WebP")).toBeTruthy();
    // Ô khác và ảnh khác giữ nguyên
    expect((screen.getByLabelText("Tên cụm sân") as HTMLInputElement).value).toBe("Tên mới sửa");
    expect(photoTiles()).toHaveLength(3);
    expect(saveButton().disabled).toBe(false);

    fireEvent.click(saveButton());
    await waitFor(() => expect(saveCalls()).toHaveLength(1));
    const body = JSON.parse(String(saveCalls()[0][1]?.body));
    expect(body).toMatchObject({
      name: "Tên mới sửa",
      coverImage: "football-1",
      gallery: ["football-2"],
    });
  }, 20_000);

  it("TC-798: 400 BAD_REQUEST gallery.<i> → câu tiếng Việt dưới phần ảnh, form giữ dữ liệu", async () => {
    saveResponse = () =>
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "Dữ liệu không hợp lệ",
          details: [
            {
              field: "gallery.1",
              message: "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại",
            },
          ],
        },
      });
    setup();
    fireEvent.change(screen.getByLabelText("Địa chỉ"), {
      target: { value: "77 Đường Thử, Quận 5" },
    });
    fireEvent.click(saveButton());

    const message = "Ảnh không hợp lệ hoặc đã bị gỡ, vui lòng chọn lại";
    await waitFor(() =>
      expect(
        within(document.querySelector("fieldset") as HTMLElement).getByRole("alert").textContent,
      ).toBe(message),
    );
    expect(document.body.textContent).not.toMatch(/gallery\.|400|BAD_REQUEST/);
    expect((screen.getByLabelText("Địa chỉ") as HTMLInputElement).value).toBe(
      "77 Đường Thử, Quận 5",
    );
  }, 20_000);

  it("400 coverImage (không chỉ số) cũng hiện dưới phần ảnh", async () => {
    saveResponse = () =>
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "x",
          details: [{ field: "coverImage", message: "Ảnh bìa không có trong thư viện ảnh" }],
        },
      });
    setup();
    fireEvent.change(screen.getByLabelText("Địa chỉ"), {
      target: { value: "77 Đường Thử, Quận 5" },
    });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(screen.getByText("Ảnh bìa không có trong thư viện ảnh")).toBeTruthy(),
    );
  }, 20_000);

  it("TC-799: sửa ảnh rồi 'Huỷ thay đổi' → không gọi lưu, upload đang chạy bị huỷ, ảnh cũ trở lại", async () => {
    setup();
    fireEvent.click(within(photoTiles()[1]).getByRole("button", { name: "Gỡ ảnh" }));
    fireEvent.change(await fileInput(), { target: { files: [jpg("a.jpg")] } });
    expect(photoTiles()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Huỷ thay đổi" }));
    expect(FakeXhr.all[0].aborted).toBe(true);
    expect(photoTiles()).toHaveLength(2);
    expect(within(photoTiles()[0]).getByText("Ảnh bìa")).toBeTruthy();
    expect(screen.queryByText("Đang tải ảnh, vui lòng chờ")).toBeNull();
    expect(saveCalls()).toHaveLength(0);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  }, 20_000);

  it("rời form (unmount) khi đang tải → huỷ request", async () => {
    setup();
    fireEvent.change(await fileInput(), { target: { files: [jpg("a.jpg")] } });
    cleanup();
    expect(FakeXhr.all[0].aborted).toBe(true);
  }, 20_000);
});
