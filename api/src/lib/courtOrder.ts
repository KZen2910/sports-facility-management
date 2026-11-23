// Thứ tự tên kiểu tiếng Việt, số theo giá trị: "Sân 2" trước "Sân 10". Dùng chung cho lưới giờ
// công khai (venue-browse 2.5) và lịch nhân viên (staff-schedule 2.3, 2.5).
export const viCollator = new Intl.Collator("vi", { numeric: true });

// Sắp sân con theo tên môn rồi tên sân, cuối cùng theo id (tất định).
export const byCourtOrder = <T extends { id: number; name: string; sport: { name: string } }>(
  a: T,
  b: T,
) =>
  viCollator.compare(a.sport.name, b.sport.name) ||
  viCollator.compare(a.name, b.name) ||
  a.id - b.id;
