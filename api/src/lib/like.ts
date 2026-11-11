// LIKE coi % và _ là ký tự đại diện, \ là ký tự thoát: thoát cả ba để tìm đúng chuỗi người dùng gõ.
// Dùng chung cho tìm cụm sân ở trang quản trị (venues) và trang công khai (browse).
export const escapeLike = (q: string): string => q.replace(/[\\%_]/g, (ch) => `\\${ch}`);
