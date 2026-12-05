// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { body, stubLayout } from "../test-utils";
import { avoidRects, hasForeignDialog, watchForeignDialogs } from "./dialogs";

beforeEach(() => stubLayout());
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const open = (html: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  document.body.appendChild(holder);
  return holder;
};

describe("hộp thoại lạ", () => {
  it("hộp thoại KHÔNG chứa đích là lạ; hộp thoại chứa đích (bước inDialog) thì không", () => {
    body(`<div role="dialog" data-state="open" id="d"><img data-tour="checkin-qr-image" id="qr"></div>
      <button id="outside"></button>`);
    expect(hasForeignDialog(document.getElementById("qr"))).toBe(false);
    expect(hasForeignDialog(document.getElementById("outside"))).toBe(true);
    expect(hasForeignDialog(null)).toBe(true);
  });

  it("đóng (data-state=closed) hoặc không có thì không lạ", () => {
    body(`<div role="dialog" data-state="closed"></div>`);
    expect(hasForeignDialog(null)).toBe(false);
  });

  it("watchForeignDialogs báo khi mở và khi đóng, chỉ khi trạng thái đổi", async () => {
    body(`<button id="t"></button>`);
    const onChange = vi.fn();
    const stop = watchForeignDialogs(() => document.getElementById("t"), onChange);
    const dialog = open(`<div role="alertdialog" data-state="open"></div>`);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(onChange).toHaveBeenLastCalledWith(true);
    dialog.remove();
    await new Promise((r) => setTimeout(r, 0));
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(onChange).toHaveBeenCalledTimes(2);
    stop();
  });
});

describe("avoidRects (BR-11)", () => {
  it("gồm [data-tour-avoid], role=alert, toast; bỏ phần tử ẩn và lớp hướng dẫn", () => {
    body(`
      <section data-tour-avoid></section>
      <p role="alert"></p>
      <li data-sonner-toast></li>
      <div data-tour-avoid data-test-hidden></div>
      <div data-tour-layer><p role="alert"></p></div>`);
    expect(avoidRects()).toHaveLength(3);
  });
});
