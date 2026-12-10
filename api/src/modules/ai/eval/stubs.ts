import type { ToolOutcome } from "../ai.types";
import { ALL_TOOLS } from "../tools/registry";
import { ToolError, type ToolContext, type ToolDefinition } from "../tools/tool";

// Bộ tool GIẢ cho eval mock trong CI (không cần DB): giữ NGUYÊN schema Zod, tên, nhóm người dùng của tool
// thật, nên kiểm được schema, quyền và chặn ghi; chỉ phần dữ liệu trả về là dữ liệu cố định.
// Không tool giả nào ghi gì (kể cả kho đề xuất, trừ việc dựng thẻ giả không lưu).
const STUB_VENUE = { slug: "demo-abc", name: "CLB Demo ABC", address: "Quận 7" };

const stubOutcome = (
  name: string,
  input: Record<string, unknown>,
  ctx: ToolContext,
): ToolOutcome => {
  const ngay = typeof input["ngay"] === "string" ? input["ngay"] : "2026-12-11";
  const [y, m, d] = ngay.split("-");
  const date = `${d}/${m}/${y}`;
  switch (name) {
    case "tim_san":
      return {
        data: {
          ngay: date,
          courts: [
            {
              venue: STUB_VENUE,
              court: { id: 1, name: "Sân 1", sport: "Pickleball" },
              start: "18:00",
              end: "19:00",
              price: "120.000 ₫",
            },
          ],
        },
        effects: {
          links: [{ type: "venue", slug: STUB_VENUE.slug, label: `Xem sân ${STUB_VENUE.name}` }],
        },
      };
    case "gio_trong":
      return {
        data: {
          venue: STUB_VENUE,
          ngay: date,
          courts: [
            {
              id: 1,
              name: "Sân 1",
              sport: "Pickleball",
              gio_trong: ["06:00–18:00", "19:00–23:00"],
            },
          ],
        },
        effects: {
          links: [{ type: "venue", slug: STUB_VENUE.slug, label: `Xem sân ${STUB_VENUE.name}` }],
        },
      };
    case "bao_gia":
      return { data: { ngay: date, totalPrice: "360.000 ₫", durationMinutes: 120 } };
    case "chinh_sach":
      return { data: { noi_dung: "Chính sách (giả lập)" } };
    case "goi_y_nut":
      return {
        data: { ok: true },
        effects: { action: input["loai"] === "gap_nhan_vien" ? "handoff" : "login" },
      };
    case "don_cua_toi":
      return {
        data: { bookings: [{ id: 1, venue: STUB_VENUE.name, court: "Sân 1", ngay: date }] },
      };
    default: {
      // de_xuat_dat / de_xuat_huy: thẻ giả (không lưu vào kho)
      if (ctx.turn.cardIssued)
        throw new ToolError("CHI_MOT_THE", "Mỗi câu trả lời chỉ có một thẻ xác nhận");
      ctx.turn.cardIssued = true;
      if (input["so_tuan"] !== undefined) {
        return {
          data: { dinh_ky: true },
          effects: {
            links: [
              {
                type: "booking",
                courtId: 1,
                date: ngay,
                start: "19:00",
                duration: 120,
                mode: "recurring",
                weeks: Number(input["so_tuan"]),
                label: "Đặt định kỳ",
              },
            ],
          },
        };
      }
      const now = ctx.now;
      return {
        data: { da_tao_the_xac_nhan: true },
        effects: {
          card: {
            id: "00000000-0000-4000-8000-000000000000",
            kind: name === "de_xuat_huy" ? "CANCEL" : "BOOK",
            status: "PENDING",
            expiresAt: new Date(now.getTime() + 600_000).toISOString(),
            venue: { slug: STUB_VENUE.slug, name: STUB_VENUE.name },
            court: { id: 1, name: "Sân 1", sport: "Pickleball" },
            startAt: now.toISOString(),
            endAt: now.toISOString(),
            totalPrice: "360000",
            bookingId: name === "de_xuat_huy" ? 1 : null,
          },
        },
      };
    }
  }
};

export const stubTool = (tool: ToolDefinition): ToolDefinition => ({
  ...tool,
  execute: (raw, ctx) => {
    const parsed = tool.input.safeParse(raw); // schema THẬT
    if (!parsed.success) {
      return Promise.reject(
        new ToolError("THAM_SO_SAI", parsed.error.issues.map((i) => i.message).join("; ")),
      );
    }
    const input = (
      typeof parsed.data === "object" && parsed.data !== null ? parsed.data : {}
    ) as Record<string, unknown>;
    return Promise.resolve(stubOutcome(tool.name, input, ctx));
  },
});

export const stubToolsFor = (audience: "guest" | "customer"): readonly ToolDefinition[] =>
  ALL_TOOLS.filter((t) => audience === "customer" || t.audience === "public").map(stubTool);
