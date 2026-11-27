// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { venueImageAlt } from "@/lib/venue-images";
import type { VenueDetail } from "../types";
import { VenueForm } from "./venue-form";

// Form cụm sân + ảnh (ui-polish 1b): gửi coverImage / gallery; 400 của API hiện tiếng Việt dưới đúng
// nhóm ảnh (kể cả lỗi từng ảnh `gallery.<i>`).

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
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

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <VenueForm venue={venue} />
    </QueryClientProvider>,
  );
}

const gallery = () => screen.getByRole("group", { name: "Bộ ảnh (không bắt buộc)" });
const cover = () => screen.getByRole("group", { name: "Ảnh bìa" });
const pick = (group: HTMLElement, role: "radio" | "checkbox", key: string) =>
  within(group).getByRole(role, { name: new RegExp(venueImageAlt(key)) });

describe("VenueForm – ảnh cụm sân", () => {
  it("hiện ảnh đang lưu; đổi ảnh rồi Lưu → PUT gửi coverImage và gallery", async () => {
    setup();
    expect((pick(cover(), "radio", "football-1") as HTMLInputElement).checked).toBe(true);
    expect((pick(gallery(), "checkbox", "football-2") as HTMLInputElement).checked).toBe(true);

    fireEvent.click(pick(cover(), "radio", "football-2")); // ảnh bìa mới rời khỏi bộ ảnh
    fireEvent.click(pick(gallery(), "checkbox", "football-3"));
    fireEvent.click(pick(gallery(), "checkbox", "football-1"));
    fetchMock.mockResolvedValueOnce(
      json(200, {
        data: { ...venue, coverImage: "football-2", gallery: ["football-3", "football-1"] },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/admin/venues/3");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      coverImage: "football-2",
      gallery: ["football-3", "football-1"],
    });
    // Nhiều getByRole trên DOM lớn: chậm khi cả bộ test chạy song song (mặc định 5 giây không đủ)
  }, 20_000);

  it("400 BAD_REQUEST gallery.<i> → câu tiếng Việt dưới nhóm bộ ảnh, không có thông báo chung", async () => {
    setup();
    fetchMock.mockResolvedValueOnce(
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "Dữ liệu không hợp lệ",
          details: [{ field: "gallery.0", message: "Ảnh không có trong thư viện ảnh" }],
        },
      }),
    );
    fireEvent.click(pick(gallery(), "checkbox", "football-3")); // làm form "đã sửa"
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));

    await waitFor(() =>
      expect(within(gallery()).getByRole("alert").textContent).toBe(
        "Ảnh không có trong thư viện ảnh",
      ),
    );
    expect(within(cover()).queryByRole("alert")).toBeNull();
  });

  it("400 coverImage → lỗi dưới nhóm ảnh bìa", async () => {
    setup();
    fetchMock.mockResolvedValueOnce(
      json(400, {
        error: {
          code: "BAD_REQUEST",
          message: "Dữ liệu không hợp lệ",
          details: [{ field: "coverImage", message: "Ảnh bìa không có trong thư viện ảnh" }],
        },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() =>
      expect(within(cover()).getByRole("alert").textContent).toBe(
        "Ảnh bìa không có trong thư viện ảnh",
      ),
    );
  });
});
