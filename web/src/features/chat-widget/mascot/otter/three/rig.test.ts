import { describe, expect, it } from "vitest";
import { EXPRESSIONS } from "../../expression";
import { WAVE_DURATION_S, poseAt } from "../../pose";
import { rigFor } from "./rig";

const rig = (state: Parameters<typeof poseAt>[0], tState = 0.3, t = 1, reduced = false) =>
  rigFor({
    face: EXPRESSIONS[state],
    pose: poseAt(state, tState, t, reduced, 0.5),
    gaze: { x: 0, y: 0 },
  });

describe("rigFor / poseAt (chat-widget TC-122)", () => {
  it("wave: tay phải giơ lên và dao động đúng 2 nhịp trong 1,6 giây", () => {
    const samples = Array.from(
      { length: 161 },
      (_, i) => poseAt("wave", (i / 160) * WAVE_DURATION_S, 0, false).armWave,
    );
    let peaks = 0;
    for (let i = 1; i < samples.length - 1; i += 1) {
      if (samples[i] > samples[i - 1] && samples[i] >= samples[i + 1] && samples[i] > 0.9)
        peaks += 1;
    }
    expect(peaks).toBe(2);
    expect(Math.abs(rig("wave").rightArmRotZ)).toBeGreaterThan(2);
  });

  it("sorry: tai cụp, có mồ hôi", () => {
    const r = rig("sorry");
    expect(r.earLeftRotZ).toBeGreaterThan(0.8);
    expect(r.earRightRotZ).toBeLessThan(-0.8);
    expect(r.sweatOpacity).toBe(1);
  });

  it("thinking: đầu nghiêng, tay đưa lên cằm; idle thì không", () => {
    expect(Math.abs(rig("thinking").headRotZ)).toBeGreaterThan(0.15);
    expect(rig("idle").headRotZ).toBeCloseTo(0);
    expect(poseAt("thinking", 1, 1, false).chin).toBe(1);
  });

  it("happy: đuôi vẫy mạnh, nảy người lúc mới vào", () => {
    const wag = Array.from({ length: 50 }, (_, i) => poseAt("happy", 1, i / 20, false).tailWag);
    expect(Math.max(...wag.map(Math.abs))).toBeGreaterThan(0.9);
    expect(poseAt("happy", 0.25, 1, false).bounce).toBeGreaterThan(0.9);
    expect(poseAt("happy", 1, 1, false).bounce).toBe(0);
  });

  it("idle rảnh lâu hơn 8 giây thì tung bóng một lần rồi thôi", () => {
    expect(poseAt("idle", 7.9, 0, false).toss).toBe(0);
    expect(poseAt("idle", 8.5, 0, false).toss).toBeGreaterThan(0.9);
    expect(poseAt("idle", 9.1, 0, false).toss).toBe(0);
  });

  it("point: tay chỉ xuống nút liên kết", () => {
    expect(poseAt("point", 0.1, 0, false).armPoint).toBe(1);
  });

  it("reduced-motion: không nhún, vẫy đuôi, tung bóng, nảy, gật, dao động tay; vẫn thấy tay giơ", () => {
    for (const state of ["idle", "happy", "wave", "talking"] as const) {
      const p = poseAt(state, 8.5, 1.3, true, 1);
      expect(p.bob).toBe(0);
      expect(p.tailWag).toBe(0);
      expect(p.toss).toBe(0);
      expect(p.bounce).toBe(0);
      expect(p.nod).toBe(0);
      expect(p.armWave).toBe(0);
    }
    expect(poseAt("wave", 0.2, 0, true).armRaise).toBe(1);
  });

  it("miệng: cười thì cung hướng xuống, mếu thì hướng lên; mắt nhắm thì scale nhỏ", () => {
    expect(rig("happy").mouthSmile).toBe(true);
    expect(rig("sorry").mouthSmile).toBe(false);
    expect(rig("happy").eyeScaleY).toBeCloseTo(0.6);
  });
});
