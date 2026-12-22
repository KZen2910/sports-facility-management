import { describe, expect, it } from "vitest";
import { injectSeasonsIntoHtml } from "../../e2e/season-inject";

// B-16: trang notFound() ném từ page (/venues/slug-khong-co) là "vỏ lỗi" của Next, không có thẻ
// <script id="sfc-seasons"> trong HTML; e2e chỉ thay thẻ này nên cấu hình Tết tiêm vào không tới được trang.

const SERVER = [{ id: "noel", mode: "AUTO", scope: "TOGGLE", priority: 1 }];
const INJECTED = JSON.stringify([
  { id: "tet", mode: "ON", scope: "SITE", priority: 0, calendar: "LUNAR" },
]).replace(/</g, "\\u003c");

/** Chuỗi RSC Next nhúng trong HTML: phần tử script cấu hình nằm trong chuỗi JS chứa chuỗi JSON. */
function flightHtml(json: string): string {
  const flight = `3:["$","script",null,{"type":"application/json","id":"sfc-seasons","dangerouslySetInnerHTML":{"__html":${JSON.stringify(json)}}},"$1"]\n`;
  return `<html id="__next_error__"><head></head><body><script>self.__next_f.push([1,${JSON.stringify(flight)}])</script></body></html>`;
}

/** Đọc lại cấu hình từ chuỗi RSC trong HTML (đảo hai lớp escape). */
function readFlightConfig(html: string): unknown {
  const literal = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/.exec(html)?.[1];
  const flight = JSON.parse(literal ?? '""') as string;
  const payload = /"__html":("(?:[^"\\]|\\.)*")\}/.exec(flight)?.[1];
  return JSON.parse(JSON.parse(payload ?? '""') as string);
}

describe("injectSeasonsIntoHtml", () => {
  it("HTML thường: thay nội dung thẻ script sfc-seasons", () => {
    const html = `<head><script type="application/json" id="sfc-seasons">${JSON.stringify(SERVER)}</script></head>`;
    const out = injectSeasonsIntoHtml(html, INJECTED);
    expect(out).toBe(
      `<head><script type="application/json" id="sfc-seasons">${INJECTED}</script></head>`,
    );
  });

  it("vỏ lỗi __next_error__ (404 do page ném): thay cấu hình trong chuỗi RSC", () => {
    const html = flightHtml(JSON.stringify(SERVER));
    expect(html).not.toContain('<script type="application/json" id="sfc-seasons"');
    expect(readFlightConfig(html)).toEqual(SERVER);
    const out = injectSeasonsIntoHtml(html, INJECTED);
    expect(readFlightConfig(out)).toEqual(JSON.parse(INJECTED));
    // Phần còn lại của HTML giữ nguyên
    expect(out.startsWith('<html id="__next_error__">')).toBe(true);
  });

  it("vỏ lỗi: cấu hình có dấu nháy / ký tự `<` đã escape vẫn đọc lại đúng", () => {
    const tricky = JSON.stringify([
      { id: "tet", mode: "ON", scope: "SITE", note: 'a"b\\c<d' },
    ]).replace(/</g, "\\u003c");
    const out = injectSeasonsIntoHtml(flightHtml(JSON.stringify(SERVER)), tricky);
    expect(readFlightConfig(out)).toEqual(JSON.parse(tricky));
  });

  it("HTML không có chỗ nào để thay: báo lỗi (không im lặng chạy với cấu hình thật)", () => {
    expect(() => injectSeasonsIntoHtml("<html><body>x</body></html>", INJECTED)).toThrow(
      /sfc-seasons/,
    );
  });
});
