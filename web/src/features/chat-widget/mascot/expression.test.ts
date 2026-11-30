import { describe, expect, it } from "vitest";
import { EXPRESSIONS, MAX_DT, damp, dampFace, gazeTarget, mouthForChar } from "./expression";
import { MASCOT_STATES, type FaceParams } from "./types";

describe("EXPRESSIONS (chat-widget TC-111)", () => {
  it("đủ 7 trạng thái", () => {
    expect(Object.keys(EXPRESSIONS).sort()).toEqual([...MASCOT_STATES].sort());
  });

  it("mỗi tham số nằm trong khoảng quy định", () => {
    for (const state of MASCOT_STATES) {
      const p = EXPRESSIONS[state];
      expect(p.eyeOpen, state).toBeGreaterThanOrEqual(0);
      expect(p.eyeOpen, state).toBeLessThanOrEqual(1);
      expect(Math.abs(p.browRaise)).toBeLessThanOrEqual(1);
      expect(Math.abs(p.browTilt)).toBeLessThanOrEqual(1);
      expect(p.mouthOpen).toBeGreaterThanOrEqual(0);
      expect(p.mouthOpen).toBeLessThanOrEqual(1);
      expect(Math.abs(p.mouthCurve)).toBeLessThanOrEqual(1);
      expect(p.earDroop).toBeGreaterThanOrEqual(0);
      expect(p.earDroop).toBeLessThanOrEqual(1);
      expect(p.sweat).toBeGreaterThanOrEqual(0);
      expect(p.sweat).toBeLessThanOrEqual(1);
      expect(p.blush).toBeGreaterThanOrEqual(0);
      expect(p.blush).toBeLessThanOrEqual(1);
      expect(Math.abs(p.headTilt)).toBeLessThanOrEqual(0.3);
    }
  });

  it("sorry: tai cụp hẳn, có mồ hôi; chỉ sorry có mồ hôi", () => {
    expect(EXPRESSIONS.sorry.earDroop).toBe(1);
    expect(EXPRESSIONS.sorry.sweat).toBe(1);
    for (const state of MASCOT_STATES) {
      if (state !== "sorry") expect(EXPRESSIONS[state].sweat).toBe(0);
    }
  });

  it("khớp bảng thiết kế 4.5: happy mắt cười, nghĩ nghiêng đầu 0.2", () => {
    expect(EXPRESSIONS.happy.eyeOpen).toBe(0.6);
    expect(EXPRESSIONS.happy.mouthCurve).toBe(1);
    expect(EXPRESSIONS.thinking.headTilt).toBe(0.2);
    expect(EXPRESSIONS.wave.mouthCurve).toBe(0.9);
  });
});

describe("damp (TC-112)", () => {
  it("hội tụ về đích, không vượt quá", () => {
    let v = 0;
    for (let i = 0; i < 200; i += 1) {
      v = damp(v, 1, 10, 0.016);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(v).toBeCloseTo(1, 5);
  });

  it("dt = 0 giữ nguyên; dt lớn bị chặn ở MAX_DT", () => {
    expect(damp(0.3, 1, 10, 0)).toBeCloseTo(0.3, 12);
    expect(damp(0, 1, 10, 5)).toBeCloseTo(damp(0, 1, 10, MAX_DT), 10);
    expect(damp(0, 1, 10, 5)).toBeLessThan(1);
    expect(damp(0.3, 1, 10, -1)).toBeCloseTo(0.3, 12);
  });

  it("dampFace đi mọi tham số về đích", () => {
    let face: FaceParams = { ...EXPRESSIONS.idle };
    for (let i = 0; i < 300; i += 1) face = dampFace(face, EXPRESSIONS.sorry, 10, 0.05);
    expect(face.earDroop).toBeCloseTo(1, 4);
    expect(face.sweat).toBeCloseTo(1, 4);
    expect(face.headTilt).toBeCloseTo(-0.15, 4);
  });
});

describe("mouthForChar (TC-113)", () => {
  it("nguyên âm rộng 0.8", () => {
    for (const ch of ["a", "ơ", "ô", "ă", "â", "ạ", "ấ", "ờ"])
      expect(mouthForChar(ch), ch).toBe(0.8);
  });
  it("nguyên âm hẹp 0.5", () => {
    for (const ch of ["e", "ư", "y", "i", "u", "ê", "ế"]) expect(mouthForChar(ch), ch).toBe(0.5);
  });
  it("phụ âm 0.25", () => {
    for (const ch of ["b", "đ", "n", "g"]) expect(mouthForChar(ch), ch).toBe(0.25);
  });
  it("khoảng trắng và dấu câu 0", () => {
    for (const ch of [" ", ".", ",", "?", "\n", ""])
      expect(mouthForChar(ch), JSON.stringify(ch)).toBe(0);
  });
  it("hoa thường như nhau", () => {
    expect(mouthForChar("A")).toBe(mouthForChar("a"));
    expect(mouthForChar("Ơ")).toBe(0.8);
  });
});

describe("gazeTarget", () => {
  it("nghĩ liếc lên, chỉ tay nhìn xuống, còn lại theo chuột hoặc thẳng", () => {
    expect(gazeTarget("thinking", null).y).toBeLessThan(0);
    expect(gazeTarget("point", { x: 1, y: 1 }).y).toBeGreaterThan(0);
    expect(gazeTarget("idle", { x: 0.5, y: -0.2 })).toEqual({ x: 0.5, y: -0.2 });
    expect(gazeTarget("idle", null)).toEqual({ x: 0, y: 0 });
  });
});
