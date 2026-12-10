import { z } from "zod";
import { formatVnd } from "../../../lib/vnFormat";
import { addDaysToDateString } from "../../../utils/time";
import { getDailyReport } from "../../admin-dashboard/dashboard.daily";
import { assertActor, dateParam, todayVn } from "./mcp-format";
import { cumParam, venueIdOfSlug } from "./mcp-venues";
import { ToolError, defineTool } from "./tool";
import { displayDate } from "./vn-time";

// bao_cao_ngay (design mcp-server 5.3, US-04, BR-09): báo cáo MỘT ngày (mặc định hôm nay giờ VN), tuỳ chọn
// một cụm. Số doanh thu / đơn / lấp đầy dùng đúng hàm của /admin; số việc là số TẠI LÚC HỎI (TQ-8).

const MAX_DAYS_BACK = 31;

const input = z.strictObject({
  ngay: dateParam("Ngày cần báo cáo (mặc định hôm nay)").optional(),
  cum: cumParam.optional(),
});

export const baoCaoNgay = defineTool({
  name: "bao_cao_ngay",
  description:
    "Báo cáo kinh doanh MỘT ngày (mặc định hôm nay, giờ Việt Nam; từ 31 ngày trước đến hôm nay), tuỳ chọn một " +
    "cụm: doanh thu và % so với hôm trước, số đơn chơi, đã nhận sân (x/y), đơn mới đặt, đơn huỷ, tỷ lệ lấp " +
    "đầy và 3 khung giờ cao nhất / thấp nhất, số việc quá hạn và chưa xong (là số tại lúc hỏi). " +
    "so_voi_hom_truoc là % thay đổi doanh thu so với hôm trước (null nếu hôm trước không có doanh thu).",
  audience: "admin",
  effect: "read",
  input,
  run: async (args, ctx) => {
    assertActor(ctx.actor, "admin");
    const today = todayVn(ctx.now);
    const date = args.ngay ?? today;
    const earliest = addDaysToDateString(today, -MAX_DAYS_BACK);
    if (date < earliest || date > today) {
      throw new ToolError(
        "NGAY_NGOAI_KHOANG",
        `Chỉ xem được báo cáo từ ${displayDate(earliest)} đến hôm nay`,
      );
    }
    const venueId = args.cum === undefined ? undefined : await venueIdOfSlug(args.cum);
    const report = await getDailyReport({ date, venueId }, ctx.now);
    const rate = (h: { label: string; rate: number }) => ({ gio: h.label, ty_le: h.rate });

    return {
      data: {
        ngay: displayDate(date),
        doanh_thu: formatVnd(report.revenue.amount.toFixed(0)),
        doanh_thu_hom_truoc: formatVnd(report.revenue.previousAmount.toFixed(0)),
        so_voi_hom_truoc: report.revenue.changePercent,
        don_choi: report.counts.playing,
        da_nhan_san: `${report.counts.checkedIn}/${report.counts.playing}`,
        don_moi: report.counts.created,
        don_huy: report.counts.cancelled,
        lap_day: report.occupancy.rate,
        gio_cao_nhat: report.occupancy.highest.map(rate),
        gio_thap_nhat: report.occupancy.lowest.map(rate),
        viec_qua_han: report.tasks.overdue,
        viec_chua_xong: {
          moi: report.tasks.open.NEW,
          da_giao: report.tasks.open.ASSIGNED,
          dang_lam: report.tasks.open.IN_PROGRESS,
        },
        ...(date === today
          ? {}
          : { ghi_chu: `Số việc là số tại lúc hỏi, không phải của ngày ${displayDate(date)}` }),
      },
      effects: { links: [{ type: "path", href: "/admin", label: "Mở Tổng quan" }] },
    };
  },
});
