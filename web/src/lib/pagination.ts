// Hàm thuần của phân trang, dùng chung cho /venues (link) và /account/bookings (design my-account 4.1).

/** Các trang hiển thị: luôn có 1 và cuối, quanh trang hiện tại ±1; "…" khi bị ngắt quãng. */
export function pageItems(current: number, total: number): Array<number | "gap"> {
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items: Array<number | "gap"> = [];
  sorted.forEach((page, i) => {
    if (i > 0 && page - sorted[i - 1] > 1) items.push("gap");
    items.push(page);
  });
  return items;
}
