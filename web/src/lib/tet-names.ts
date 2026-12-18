// Tên can chi của các năm Tết trong TET_CALENDAR. Tách khỏi lib/tet-calendar.ts để bundle chung không mang
// chuỗi chỉ dùng ở màn cài đặt (card Tết) và test. Thêm năm mới ở TET_CALENDAR thì thêm tên ở đây
// (tet-calendar.test.ts kiểm đủ và đúng chu kỳ 60).
export const TET_NAMES: Readonly<Record<number, string>> = {
  2027: "Đinh Mùi",
  2028: "Mậu Thân",
  2029: "Kỷ Dậu",
  2030: "Canh Tuất",
  2031: "Tân Hợi",
  2032: "Nhâm Tý",
  2033: "Quý Sửu",
  2034: "Giáp Dần",
  2035: "Ất Mão",
  2036: "Bính Thìn",
};
