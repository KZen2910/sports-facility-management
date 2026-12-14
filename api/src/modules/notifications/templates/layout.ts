import { type TrustedHtml, html, trusted } from "./html";

// Khung thư chung và cách dựng HTML + text từ CÙNG một nội dung (design email 3, BR-06):
// - HTML: bảng 1 cột rộng tối đa 600px, width:100% (đọc được trên điện thoại 375px), CSS inline,
//   KHÔNG ảnh / font / CSS ngoài, chữ hệ thống, link dạng <a> có nền.
// - Text: cùng nội dung, mỗi ý một dòng, link viết đủ URL, KHÔNG escape (không phải HTML).
// Mọi chữ đi vào HTML qua html`` nên được escape; chỉ khung do file này dựng là trusted.

export type InfoRow = readonly [label: string, value: string];
export type Link = { label: string; href: string };
// Mã QR check-in (ADR-0015): ảnh PNG đính kèm inline theo `cid`, kèm mã chữ để nhập tay khi camera hỏng
export type QrItem = { cid: string; label: string; code: string };

export type Block =
  | { type: "p"; text: string }
  | { type: "info"; rows: readonly InfoRow[] }
  | { type: "table"; head: readonly string[]; rows: readonly (readonly string[])[]; more?: string }
  | { type: "list"; title: string; items: readonly string[] }
  | { type: "links"; links: readonly Link[] }
  // Mã xác nhận in to, dễ đọc (OTP đặt lại mật khẩu)
  | { type: "code"; label: string; code: string }
  | { type: "qr"; title: string; items: readonly QrItem[] };

export type EmailContent = {
  subject: string;
  heading: string;
  blocks: readonly Block[];
  // Dòng hướng dẫn tắt loại email này (BR-14); in trước FOOTER
  footerNote?: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

export const FOOTER = "Email tự động, vui lòng không trả lời.";
// Lời chào chung cho mọi thư, KHÔNG có họ tên khách (M-2, render.ts `content`)
export const GREETING = "Chào bạn,";

const FONT = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const CELL = "padding:6px 8px;border-bottom:1px solid #e4e4e7;vertical-align:top;";

const blockHtml = (block: Block): TrustedHtml => {
  switch (block.type) {
    case "p":
      return html`<p style="margin:0 0 12px 0;">${block.text}</p>`;
    case "info":
      return html`<table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        style="width:100%;border-collapse:collapse;margin:0 0 16px 0;"
      >
        ${block.rows.map(
          ([label, value]) =>
            html`<tr>
              <td style="${trusted(CELL)}color:#52525b;width:38%;">${label}</td>
              <td style="${trusted(CELL)}font-weight:600;">${value}</td>
            </tr>`,
        )}
      </table>`;
    case "table":
      return html`<table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        style="width:100%;border-collapse:collapse;margin:0 0 16px 0;font-size:14px;"
      >
        <tr>
          ${block.head.map(
            (h) =>
              html`<th align="left" style="${trusted(CELL)}background:#f4f4f5;font-weight:600;">
                ${h}
              </th>`,
          )}
        </tr>
        ${block.rows.map(
          (row) =>
            html`<tr>
              ${row.map((cell) => html`<td style="${trusted(CELL)}">${cell}</td>`)}
            </tr>`,
        )}${
          block.more
            ? html`<tr>
                <td colspan="${block.head.length}" style="${trusted(CELL)}font-style:italic;">
                  ${block.more}
                </td>
              </tr>`
            : ""
        }
      </table>`;
    case "list":
      return html`<p style="margin:0 0 4px 0;">${block.title}</p>
        <ul style="margin:0 0 12px 0;padding-left:20px;">
          ${block.items.map((item) => html`<li>${item}</li>`)}
        </ul>`;
    case "qr":
      return html`<p style="margin:8px 0 8px 0;font-weight:600;">${block.title}</p>
        ${block.items.map(
          (item) =>
            html`<p style="margin:0 0 4px 0;">${item.label}</p>
              <img
                src="cid:${item.cid}"
                width="200"
                height="200"
                alt="Mã QR check-in"
                style="display:block;width:200px;height:200px;background:#ffffff;border:1px solid #e4e4e7;margin:0 0 4px 0;"
              />
              <p
                style="margin:0 0 16px 0;font-family:monospace;font-size:12px;word-break:break-all;"
              >
                ${item.code}
              </p>`,
        )}`;
    case "code":
      return html`<p style="margin:0 0 4px 0;">${block.label}</p>
        <p
          style="margin:0 0 16px 0;font-family:monospace;font-size:32px;font-weight:700;letter-spacing:6px;"
        >
          ${block.code}
        </p>`;
    case "links":
      return html`<p style="margin:8px 0 16px 0;">
        ${block.links.map(
          (link) =>
            html`<a
              href="${link.href}"
              style="display:inline-block;padding:10px 16px;margin:0 8px 8px 0;background:#16a34a;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;"
              >${link.label}</a
            >`,
        )}
      </p>`;
  }
};

export const toHtml = (content: EmailContent): string =>
  html`<!doctype html>
    <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${content.subject}</title>
      </head>
      <body style="margin:0;padding:0;background:#f4f4f5;">
        <table
          role="presentation"
          width="100%"
          cellpadding="0"
          cellspacing="0"
          style="width:100%;background:#f4f4f5;"
        >
          <tr>
            <td align="center" style="padding:16px 8px;">
              <table
                role="presentation"
                width="100%"
                cellpadding="0"
                cellspacing="0"
                style="width:100%;max-width:600px;background:#ffffff;border-radius:8px;font-family:${trusted(FONT)};color:#18181b;font-size:15px;line-height:1.5;"
              >
                <tr>
                  <td style="padding:24px 20px;">
                    <h1 style="margin:0 0 16px 0;font-size:20px;line-height:1.3;">
                      ${content.heading}
                    </h1>
                    <p style="margin:0 0 12px 0;">${GREETING}</p>
                    ${content.blocks.map(blockHtml)}
                  </td>
                </tr>
              </table>
              <p
                style="margin:12px 0 0 0;font-family:${trusted(FONT)};font-size:12px;color:#71717a;"
              >
                ${content.footerNote ?? ""}${content.footerNote ? trusted("<br />") : ""}${FOOTER}
              </p>
            </td>
          </tr>
        </table>
      </body>
    </html>`.value;

const blockText = (block: Block): string[] => {
  switch (block.type) {
    case "p":
      return [block.text];
    case "info":
      return block.rows.map(([label, value]) => `${label}: ${value}`);
    case "table":
      return [
        ...block.rows.map((row) => `- ${row.join(" · ")}`),
        ...(block.more ? [block.more] : []),
      ];
    case "list":
      return [block.title, ...block.items.map((item) => `- ${item}`)];
    case "code":
      return [`${block.label}: ${block.code}`];
    case "links":
      return block.links.map((link) => `${link.label}: ${link.href}`);
    case "qr":
      return [block.title, ...block.items.flatMap((item) => [item.label, `Mã: ${item.code}`])];
  }
};

export const toText = (content: EmailContent): string =>
  [
    GREETING,
    "",
    content.heading,
    "",
    ...content.blocks.flatMap((block) => [...blockText(block), ""]),
    "--",
    ...(content.footerNote ? [content.footerNote] : []),
    FOOTER,
    "",
  ].join("\n");

export const renderContent = (content: EmailContent, footerNote?: string): RenderedEmail => {
  const withNote = footerNote === undefined ? content : { ...content, footerNote };
  return { subject: content.subject, html: toHtml(withNote), text: toText(withNote) };
};
