// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, callsTo, inboxItem, mockApi, renderWithClient } from "../test-utils";
import { InboxList } from "./inbox-list";

// live-chat TC-244..TC-246 (+ AC-06.2): 4 trạng thái, dòng danh sách, bộ lọc, phân trang.

const hoisted = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiFetch: hoisted.apiFetch };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const api = hoisted.apiFetch;
const meta = (over = {}) => ({ page: 1, pageSize: 20, total: 1, totalPages: 1, ...over });
const venues = (...names: string[]) => ({
  data: names.map((name, index) => ({ id: index + 1, slug: `v${index}`, name, isActive: true })),
  meta: { serverTime: "x" },
});

beforeEach(() => {
  api.mockReset();
});
afterEach(cleanup);

describe("InboxList", () => {
  it("TC-244: đang tải → skeleton; lỗi → 'Thử lại' gọi lại API", async () => {
    mockApi(api, {
      "GET /api/staff/venues": venues("Ánh Dương"),
      "GET /api/staff/inbox/conversations": () => {
        throw apiError(500, "INTERNAL_ERROR");
      },
    });
    renderWithClient(<InboxList selectedId={null} />);
    expect(screen.getByRole("status", { name: "Đang tải danh sách" })).toBeTruthy();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    const before = callsTo(api, "GET", /inbox\/conversations$/).length;
    fireEvent.click(retry);
    await waitFor(() =>
      expect(callsTo(api, "GET", /inbox\/conversations$/).length).toBeGreaterThan(before),
    );
  });

  it("TC-244: rỗng → 'Chưa có tin nhắn nào từ khách'", async () => {
    mockApi(api, {
      "GET /api/staff/venues": venues("Ánh Dương"),
      "GET /api/staff/inbox/conversations": { data: [], meta: meta({ total: 0, totalPages: 0 }) },
    });
    renderWithClient(<InboxList selectedId={null} />);
    expect(await screen.findByText("Chưa có tin nhắn nào từ khách")).toBeTruthy();
  });

  it("TC-245: dòng có tên khách, cụm, tin cuối, giờ, huy hiệu chưa đọc, nhãn 'Lời nhắn ngoài giờ'", async () => {
    mockApi(api, {
      "GET /api/staff/venues": venues("Ánh Dương"),
      "GET /api/staff/inbox/conversations": {
        data: [
          inboxItem({
            id: 11,
            unread: 3,
            openedOffDuty: true,
            customer: { id: 5, name: "Khách A" },
          }),
          inboxItem({
            id: 12,
            customer: { id: 6, name: "Khách B" },
            unread: 0,
            lastMessage: {
              kind: "SYSTEM",
              text: "",
              systemCode: "CLOSED_BY_CUSTOMER",
              senderRole: "SYSTEM",
              createdAt: "2026-12-01T03:00:00.000Z",
            },
          }),
        ],
        meta: meta({ total: 2 }),
      },
    });
    renderWithClient(<InboxList selectedId={12} />);
    const list = await screen.findByRole("list", { name: "Cuộc trò chuyện" });
    const [first, second] = within(list).getAllByRole("link");
    expect(first.getAttribute("href")).toBe("/staff/inbox/11");
    expect(first.textContent).toContain("Khách A");
    expect(first.textContent).toContain("Ánh Dương");
    expect(first.textContent).toContain("Sân còn trống không?");
    expect(first.textContent).toContain("Lời nhắn ngoài giờ");
    expect(within(first).getByLabelText("3 tin chưa đọc")).toBeTruthy();
    expect(first.getAttribute("aria-current")).toBeNull();
    expect(second.textContent).toContain("Khách đã kết thúc trò chuyện");
    expect(second.textContent).not.toContain("Lời nhắn ngoài giờ");
    expect(second.getAttribute("aria-current")).toBe("page");
  });

  it("tin cuối 80 ký tự không bị tràn: nội dung dài hiển thị theo dữ liệu máy chủ đã cắt, dạng chữ", async () => {
    const long = "x".repeat(80);
    mockApi(api, {
      "GET /api/staff/venues": venues("Ánh Dương"),
      "GET /api/staff/inbox/conversations": {
        data: [
          inboxItem({
            lastMessage: { kind: "TEXT", text: long, senderRole: "CUSTOMER", createdAt: "x" },
          }),
        ],
        meta: meta(),
      },
    });
    renderWithClient(<InboxList selectedId={null} />);
    expect(await screen.findByText(long)).toBeTruthy();
  });

  it("TC-246: bộ lọc cụm theo /api/staff/venues; chọn cụm và 'Đã kết thúc' gọi API với tham số đúng và về trang 1", async () => {
    mockApi(api, {
      "GET /api/staff/venues": venues("Ánh Dương", "Sao Mai"),
      "GET /api/staff/inbox/conversations": { data: [inboxItem()], meta: meta() },
    });
    renderWithClient(<InboxList selectedId={null} />);
    await screen.findByRole("list", { name: "Cuộc trò chuyện" });
    const select = screen.getByLabelText("Cụm sân") as HTMLSelectElement;
    await waitFor(() =>
      expect([...select.options].map((o) => o.textContent)).toEqual([
        "Tất cả cụm sân",
        "Ánh Dương",
        "Sao Mai",
      ]),
    );
    fireEvent.change(select, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Đã kết thúc" }));
    await waitFor(() => {
      const paths = callsTo(api, "GET", /inbox\/conversations$/).map(([path]) => String(path));
      expect(paths.at(-1)).toContain("status=CLOSED");
      expect(paths.at(-1)).toContain("venueId=2");
      expect(paths.at(-1)).toContain("page=1");
    });
    expect(screen.getByRole("button", { name: "Đã kết thúc" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("TC-245: phân trang 20 cuộc / trang: có nút trang trước / sau và 'Trang x / y'", async () => {
    mockApi(api, {
      "GET /api/staff/venues": venues("Ánh Dương"),
      "GET /api/staff/inbox/conversations": ({ path }: { path: string }) => ({
        data: [inboxItem({ id: path.includes("page=2") ? 21 : 1 })],
        meta: meta({ page: path.includes("page=2") ? 2 : 1, total: 40, totalPages: 2 }),
      }),
    });
    renderWithClient(<InboxList selectedId={null} />);
    expect(await screen.findByText("Trang 1 / 2")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Trang trước" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(await screen.findByText("Trang 2 / 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Trang sau" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
