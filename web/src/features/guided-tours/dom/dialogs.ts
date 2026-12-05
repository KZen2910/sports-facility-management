import { openDialogs } from "./resolve-target";

// Theo dõi hộp thoại "lạ" (design 4.7): người dùng tự mở hộp xác nhận huỷ, sheet bộ lọc… Radix modal đặt
// aria-hidden / pointer-events: none ngoài hộp thoại và giữ focus trong đó, nên lớp hướng dẫn phải ẩn.

/** Có hộp thoại đang mở mà KHÔNG chứa đích không (đích null: bất kỳ hộp thoại nào). */
export function hasForeignDialog(target: Element | null, root: ParentNode = document): boolean {
  return openDialogs(root).some((dialog) => !target || !dialog.contains(target));
}

/** Gọi `onChange(open)` khi trạng thái "có hộp thoại lạ" đổi. Trả hàm huỷ. */
export function watchForeignDialogs(
  getTarget: () => Element | null,
  onChange: (open: boolean) => void,
  doc: Document = document,
): () => void {
  let last = hasForeignDialog(getTarget(), doc);
  const observer = new MutationObserver(() => {
    const now = hasForeignDialog(getTarget(), doc);
    if (now !== last) {
      last = now;
      onChange(now);
    }
  });
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["data-state", "role"],
  });
  return () => observer.disconnect();
}

/** Hình chữ nhật các vùng cần né: khung camera, thanh xác nhận, thông báo lỗi, toast (BR-11). */
export function avoidRects(root: ParentNode = document): DOMRect[] {
  const nodes = root.querySelectorAll<HTMLElement>(
    '[data-tour-avoid], [role="alert"], [data-sonner-toast]',
  );
  const rects: DOMRect[] = [];
  for (const node of nodes) {
    if (node.getClientRects().length === 0) continue;
    if (node.closest("[data-tour-layer]")) continue;
    rects.push(node.getBoundingClientRect());
  }
  return rects;
}
