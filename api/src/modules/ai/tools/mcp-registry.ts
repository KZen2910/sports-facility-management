import { z } from "zod";
import { McpTokenScope, Role } from "../../../generated/prisma/enums";
import { hhmmToMinutes } from "../../../utils/time";
import type { ToolActor } from "../ai.types";
import { baoCaoNgay } from "./bao-cao-ngay";
import { baoGia } from "./bao-gia";
import { capNhatViec } from "./cap-nhat-viec";
import { chinhSach } from "./chinh-sach";
import { danhSachNhanVien } from "./danh-sach-nhan-vien";
import { danhSachViec } from "./danh-sach-viec";
import { donCuaToi } from "./don-cua-toi";
import { gioTrong } from "./gio-trong";
import { lichSanHomNay } from "./lich-san-hom-nay";
import { lichTong } from "./lich-tong";
import { taoViec } from "./tao-viec";
import { timSan } from "./tim-san";
import type { ToolDefinition } from "./tool";
import { viecCuaToi } from "./viec-cua-toi";

// Bộ tool của MCP (bước 25, design mcp-server 5.1, BR-05, BR-07). Dùng lại tool bước 24 và thêm 8 tool
// cho Nhân viên / Quản lý. KHÔNG có de_xuat_dat, de_xuat_huy, goi_y_nut (chỉ dùng trong chat) và không
// có tool đặt / huỷ / check-in / sửa / xoá / kéo thả việc. Không import Express.

// ----- Adapter MCP: liên kết "Đặt trên web" (AC-06.2); chat dùng bản gốc, không đổi -----
const quoteArgs = z.object({
  court_id: z.number(),
  ngay: z.string(),
  gio_bat_dau: z.string(),
  gio_ket_thuc: z.string(),
});

const baoGiaMcp: ToolDefinition = {
  ...baoGia,
  execute: async (raw, ctx) => {
    const outcome = await baoGia.execute(raw, ctx);
    const args = quoteArgs.safeParse(raw);
    if (!args.success) return outcome;
    const { court_id, ngay, gio_bat_dau, gio_ket_thuc } = args.data;
    const duration = hhmmToMinutes(gio_ket_thuc) - hhmmToMinutes(gio_bat_dau);
    const href = `/booking/new?courtId=${court_id}&date=${ngay}&start=${gio_bat_dau}&duration=${duration}`;
    return {
      ...outcome,
      effects: {
        ...outcome.effects,
        links: [...(outcome.effects?.links ?? []), { type: "path", href, label: "Đặt trên web" }],
      },
    };
  },
};

const freeResult = z.object({
  courts: z.array(z.object({ id: z.number(), gio_trong: z.array(z.string()) })),
});
const freeArgs = z.object({ ngay: z.string() });

const gioTrongMcp: ToolDefinition = {
  ...gioTrong,
  execute: async (raw, ctx) => {
    const outcome = await gioTrong.execute(raw, ctx);
    const args = freeArgs.safeParse(raw);
    const result = freeResult.safeParse(outcome.data);
    if (!args.success || !result.success) return outcome;
    const court = result.data.courts.find((c) => c.gio_trong.length > 0);
    if (!court) return outcome;
    const href = `/booking/new?courtId=${court.id}&date=${args.data.ngay}`;
    return {
      ...outcome,
      effects: {
        ...outcome.effects,
        links: [...(outcome.effects?.links ?? []), { type: "path", href, label: "Đặt trên web" }],
      },
    };
  },
};

export const MCP_TOOLS: readonly ToolDefinition[] = [
  timSan,
  gioTrongMcp,
  baoGiaMcp,
  chinhSach,
  donCuaToi,
  lichSanHomNay,
  viecCuaToi,
  capNhatViec,
  lichTong,
  baoCaoNgay,
  danhSachViec,
  danhSachNhanVien,
  taoViec,
];

export const findMcpTool = (name: string): ToolDefinition | undefined =>
  MCP_TOOLS.find((t) => t.name === name);

// Vai trò → loại actor của ToolContext
export const actorKindOf = (role: Role): "customer" | "staff" | "admin" =>
  role === Role.ADMIN ? "admin" : role === Role.STAFF ? "staff" : "customer";

export const actorFor = (role: Role, userId: number): ToolActor => ({
  kind: actorKindOf(role),
  userId,
});

// Tool có thuộc bộ của vai trò không (không xét loại token)
export const toolAllowedForRole = (tool: ToolDefinition, role: Role): boolean =>
  tool.audience === "public" || tool.audience === actorKindOf(role);

// Danh sách tool một token thấy: đúng vai trò, và tool ghi chỉ có khi token Đọc và ghi (AC-02.1)
export const toolsForPrincipal = (role: Role, scope: McpTokenScope): readonly ToolDefinition[] =>
  MCP_TOOLS.filter(
    (t) =>
      toolAllowedForRole(t, role) && (t.effect === "read" || scope === McpTokenScope.READ_WRITE),
  );
