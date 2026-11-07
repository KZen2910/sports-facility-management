import { describe, expect, it } from "vitest";
import { initialSearchText, requestSearch, syncSearchWithUrl, toSearchQ } from "./search-text";
import { readVenueListState, venueListSearch } from "./nav";

// Review "Nên sửa 1": ô tìm đồng bộ lại khi q trên URL đổi từ bên ngoài
describe("ô tìm cụm sân và q trên URL", () => {
  it("bắt đầu bằng q trên URL", () => {
    expect(initialSearchText("sao")).toEqual({ text: "sao", seenQ: "sao", requestedQ: null });
  });

  it("URL không đổi q → giữ nguyên", () => {
    const state = { text: "sao m", seenQ: "sao", requestedQ: null };
    expect(syncSearchWithUrl(state, "sao")).toBe(state);
  });

  it("q đổi do chính ô tìm ghi → giữ chữ đang gõ thêm", () => {
    let state = { ...initialSearchText(""), text: "sao" };
    state = requestSearch(state, "sao");
    state = { ...state, text: "sao mai" }; // gõ thêm trong lúc chờ chuyển trang
    expect(syncSearchWithUrl(state, "sao")).toEqual({
      text: "sao mai",
      seenQ: "sao",
      requestedQ: null,
    });
  });

  it("q đổi từ bên ngoài (bấm menu 'Cụm sân') → ô tìm theo URL", () => {
    const state = { text: "sao", seenQ: "sao", requestedQ: null };
    expect(syncSearchWithUrl(state, "")).toEqual(initialSearchText(""));
  });

  it("q đổi từ bên ngoài trong lúc đang chờ → URL thắng, bỏ yêu cầu cũ", () => {
    let state = { ...initialSearchText("a"), text: "abc" };
    state = requestSearch(state, "abc");
    expect(syncSearchWithUrl(state, "")).toEqual(initialSearchText(""));
  });

  it("yêu cầu ghi đúng q hiện tại → không chờ gì", () => {
    const state = initialSearchText("sao");
    expect(requestSearch(state, "sao")).toBe(state);
  });
});

describe("toSearchQ", () => {
  it("chữ gõ dạng NFD + khoảng trắng → q khớp với q đọc lại từ URL", () => {
    const q = toSearchQ(`  ${"Sân Ánh Dương".normalize("NFD")} `);
    const url = new URLSearchParams(venueListSearch({ q }).slice(1));
    expect(readVenueListState(url).q).toBe(q);
  });
});
