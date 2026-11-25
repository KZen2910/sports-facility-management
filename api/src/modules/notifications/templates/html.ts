// Tagged template `html\`…\`` TỰ ESCAPE mọi giá trị chèn vào (requirements BR-09, design 3):
// chỉ đoạn đã bọc `trusted(...)` – HTML do chính template dựng, kể cả kết quả của một html`` lồng
// bên trong – mới được chèn thẳng. Quên escape gần như không xảy ra được: muốn chèn HTML thô phải
// viết trusted() một cách cố ý.

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

// Đoạn HTML đã an toàn. Class riêng (không phải string) để không thể vô tình truyền chuỗi thường.
export class TrustedHtml {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

export const trusted = (value: string): TrustedHtml => new TrustedHtml(value);

export type HtmlValue =
  string | number | TrustedHtml | null | undefined | false | readonly HtmlValue[];

const render = (value: HtmlValue): string => {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof TrustedHtml) return value.value;
  if (Array.isArray(value)) return (value as readonly HtmlValue[]).map(render).join("");
  return escapeHtml(String(value));
};

export const html = (strings: TemplateStringsArray, ...values: HtmlValue[]): TrustedHtml => {
  let out = strings[0] ?? "";
  values.forEach((value, i) => {
    out += render(value) + (strings[i + 1] ?? "");
  });
  return trusted(out);
};
