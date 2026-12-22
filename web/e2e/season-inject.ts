// Tiêm cấu hình chủ đề theo mùa vào HTML trang (e2e). Hàm thuần, không import gì: có test Vitest ở
// src/test/season-inject.test.ts.
//
// Có HAI dạng HTML:
// 1. Trang bình thường: `<script type="application/json" id="sfc-seasons">[...]</script>` trong <head>.
// 2. Trang `notFound()` ném từ page (vd /venues/slug-khong-co, B-16): Next 16 trả HTML "vỏ lỗi"
//    (`<html id="__next_error__">`, head và body rỗng), trình duyệt tự dựng lại cả cây từ dữ liệu RSC
//    (`self.__next_f.push`). Không có thẻ script nào để thay, cấu hình nằm trong chuỗi RSC được escape 2 lớp
//    (chuỗi JS chứa chuỗi JSON). Nếu không thay ở đó, trang vẫn dùng cấu hình thật của máy chủ.

const SCRIPT_TAG = /(<script[^>]*id="sfc-seasons"[^>]*>)[\s\S]*?(<\/script>)/;
// ...\"id\":\"sfc-seasons\",\"dangerouslySetInnerHTML\":{\"__html\":\"<json escape 2 lớp>]\"}
// Kết thúc bằng `]\"}`: bên trong JSON không có chuỗi này (dấu `]` trong JSON luôn đi trước `,` hoặc `}`).
const FLIGHT_PAYLOAD =
  /(\\"id\\":\\"sfc-seasons\\",\\"dangerouslySetInnerHTML\\":\{\\"__html\\":\\")[\s\S]*?(\]\\"\})/;

const escapeLayer = (text: string): string => JSON.stringify(text).slice(1, -1);

/** Thay cấu hình mùa trong HTML của trang bằng `json` (mảng JSON đã dựng sẵn). */
export function injectSeasonsIntoHtml(html: string, json: string): string {
  if (SCRIPT_TAG.test(html)) {
    return html.replace(
      SCRIPT_TAG,
      (_all, open: string, close: string) => `${open}${json}${close}`,
    );
  }
  if (!json.endsWith("]")) throw new Error("injectSeasonsIntoHtml: cấu hình phải là mảng JSON");
  if (!FLIGHT_PAYLOAD.test(html)) {
    // Có cấu hình mà không thay được chỗ nào: test sẽ chạy với cấu hình thật của máy chủ mà không ai biết
    throw new Error("injectSeasonsIntoHtml: không thấy thẻ sfc-seasons lẫn dữ liệu RSC để thay");
  }
  const encoded = escapeLayer(escapeLayer(json.slice(0, -1)));
  return html.replace(
    FLIGHT_PAYLOAD,
    (_all, open: string, close: string) => `${open}${encoded}${close}`,
  );
}
