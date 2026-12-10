import { z } from "zod";
import { Role } from "../../../generated/prisma/enums";
import { formatVnd } from "../../../lib/vnFormat";
import { BOOKING_STATUS_LABEL } from "../../../lib/bookingStatus";
import { getStaffSchedule, listStaffVenues } from "../../staff/staff.service";
import type { StaffActor } from "../../staff/staff.scope";
import { assertActor, capRows, dateParam, todayVn } from "./mcp-format";
import { cumParam } from "./mcp-venues";
import { ToolError, defineTool } from "./tool";
import { displayDate } from "./vn-time";

// lich_san_hom_nay (design mcp-server 5.2, US-03): lịch HÔM NAY của các cụm nhân viên được gán. Dùng đúng
// listStaffVenues + getStaffSchedule của /staff (quyền theo staff_venues, ADR-0011), bỏ SĐT khi map.

const input = z.strictObject({
  cum: cumParam.optional(),
  ngay: dateParam("Chỉ để kiểm tra: lịch chỉ có cho hôm nay").optional(),
});

const ONLY_TODAY = "Bạn chỉ xem được lịch hôm nay của cụm được gán";

export const lichSanHomNay = defineTool({
  name: "lich_san_hom_nay",
  description:
    "Lịch các đơn đặt sân chưa huỷ HÔM NAY (giờ Việt Nam) của các cụm sân bạn được gán: mã đơn, sân, giờ, " +
    "họ tên khách, tổng tiền, trạng thái. Không có SĐT khách. Chỉ xem được hôm nay. " +
    "Check-in làm trên web: /staff",
  audience: "staff",
  effect: "read",
  input,
  run: async (args, ctx) => {
    const userId = assertActor(ctx.actor, "staff");
    const actor: StaffActor = { userId, role: Role.STAFF };
    const today = todayVn(ctx.now);
    if (args.ngay !== undefined && args.ngay !== today) {
      throw new ToolError("CHI_HOM_NAY", ONLY_TODAY);
    }
    const { data: venues } = await listStaffVenues(actor, ctx.now);
    const chosen = args.cum === undefined ? venues : venues.filter((v) => v.slug === args.cum);
    if (args.cum !== undefined && chosen.length === 0) {
      // Cụm không được gán và cụm không tồn tại: cùng một lỗi (không lộ cụm có tồn tại hay không)
      throw new ToolError("CUM_KHONG_DUOC_GAN", ONLY_TODAY);
    }
    const links = [
      { type: "path" as const, href: "/staff", label: "Mở lịch sân hôm nay (check-in)" },
    ];
    if (chosen.length === 0) {
      return {
        data: { ngay: displayDate(today), cum: [], ghi_chu: "Bạn chưa được gán cụm sân nào" },
        effects: { links },
      };
    }

    const cums: Array<{
      ten: string;
      tong_don: number;
      da_nhan_san: number;
      rows: Array<{ startAt: string; id: number; view: Record<string, unknown> }>;
    }> = [];
    for (const venue of chosen) {
      const { data } = await getStaffSchedule(actor, venue.slug, ctx.now);
      const rows = data.courts
        .flatMap((court) => court.bookings.map((b) => ({ court, b })))
        .sort((x, y) => x.b.startAt.localeCompare(y.b.startAt) || x.b.id - y.b.id)
        .map(({ court, b }) => ({
          startAt: b.startAt,
          id: b.id,
          view: {
            ma_don: b.id,
            san: court.name,
            gio: `${b.startTime}–${b.endTime}`,
            khach: b.customer.name,
            tong_tien: formatVnd(b.totalPrice),
            trang_thai: BOOKING_STATUS_LABEL[b.status],
            dinh_ky: b.recurring ? `Định kỳ ${b.recurring.index}/${b.recurring.weeks}` : null,
          },
        }));
      cums.push({
        ten: data.venue.name,
        tong_don: data.summary.total,
        da_nhan_san: data.summary.checkedIn,
        rows,
      });
    }

    // Tối đa 50 dòng cho TOÀN kết quả, lấp lần lượt từng cụm
    const all = cums.flatMap((c, index) => c.rows.map((r) => ({ index, view: r.view })));
    const { rows: kept, extra } = capRows(all);
    const don = new Map<number, Array<Record<string, unknown>>>();
    for (const r of kept) don.set(r.index, [...(don.get(r.index) ?? []), r.view]);
    return {
      data: {
        ngay: displayDate(today),
        cum: cums.map((c, index) => ({
          ten: c.ten,
          tong_don: c.tong_don,
          da_nhan_san: c.da_nhan_san,
          don: don.get(index) ?? [],
        })),
        ...extra,
      },
      effects: { links },
    };
  },
});
