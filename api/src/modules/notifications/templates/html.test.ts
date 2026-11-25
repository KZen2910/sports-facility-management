import { describe, expect, it } from "vitest";
import { escapeHtml, html, trusted } from "./html";

// email TC-042 (BR-09): tag html`` tự escape mọi giá trị không bọc trusted().

describe("email TC-042 – escapeHtml / html``", () => {
  it.each([
    ["&", "&amp;"],
    ["<", "&lt;"],
    [">", "&gt;"],
    ['"', "&quot;"],
    ["'", "&#39;"],
    ["<b>Sân</b> & \"x\" 'y'", "&lt;b&gt;Sân&lt;/b&gt; &amp; &quot;x&quot; &#39;y&#39;"],
  ])("escapeHtml(%j) → %j", (input, expected) => {
    expect(escapeHtml(input)).toBe(expected);
  });

  it("escape chuỗi, số, mảng lồng; null / undefined / false → rỗng", () => {
    const out = html`<p>${"<script>"} ${42} ${["<i>", ["&"]]} ${null}${undefined}${false}</p>`;
    expect(out.value).toBe("<p>&lt;script&gt; 42 &lt;i&gt;&amp; </p>");
  });

  it("chỉ trusted() và html`` lồng được chèn thẳng; & không bị escape hai lần", () => {
    const inner = html`<b>${"A & B"}</b>`;
    const out = html`<div>${inner}${trusted("<hr>")}${"<hr>"}</div>`;
    expect(out.value).toBe("<div><b>A &amp; B</b><hr>&lt;hr&gt;</div>");
  });

  it("giá trị trong thuộc tính không thoát được ra ngoài dấu nháy", () => {
    const out = html`<a href="${'x" onclick="alert(1)'}">y</a>`;
    expect(out.value).toBe('<a href="x&quot; onclick=&quot;alert(1)">y</a>');
  });
});
