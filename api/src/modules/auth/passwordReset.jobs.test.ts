import { afterEach, describe, expect, it, vi } from "vitest";

// forgot-password-otp: việc nền chỉ chạy tối đa MAX_CONCURRENT_RESET_JOBS cùng lúc, phần còn lại xếp hàng
// trong trần MAX_PENDING_RESET_JOBS. Service được giả: không cần DB.

const mocks = vi.hoisted(() => ({
  active: 0,
  peak: 0,
  started: 0,
  gates: [] as (() => void)[],
}));

vi.mock("./passwordReset.service", () => ({
  requestResetCode: vi.fn(async () => {
    mocks.active++;
    mocks.started++;
    mocks.peak = Math.max(mocks.peak, mocks.active);
    await new Promise<void>((resolve) => mocks.gates.push(resolve));
    mocks.active--;
    return { result: "created", userId: 1 } as const;
  }),
}));

import {
  MAX_CONCURRENT_RESET_JOBS,
  MAX_PENDING_RESET_JOBS,
  pendingPasswordResetJobs,
  scheduleCodeRequest,
} from "./passwordReset.jobs";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

const releaseAll = async (): Promise<void> => {
  while (pendingPasswordResetJobs() > 0) {
    mocks.gates.splice(0).forEach((open) => open());
    await tick();
  }
};

afterEach(async () => {
  await releaseAll();
  mocks.peak = 0;
  mocks.started = 0;
});

describe("passwordReset.jobs: giới hạn đồng thời", () => {
  it("không quá MAX_CONCURRENT_RESET_JOBS việc chạy cùng lúc, việc còn lại xếp hàng rồi chạy hết", async () => {
    const total = 7;
    for (let i = 0; i < total; i++) scheduleCodeRequest(`u${i}@test.local`);
    await tick();
    expect(mocks.started).toBe(MAX_CONCURRENT_RESET_JOBS);
    expect(pendingPasswordResetJobs()).toBe(total);

    await releaseAll();
    expect(mocks.started).toBe(total);
    expect(mocks.peak).toBeLessThanOrEqual(MAX_CONCURRENT_RESET_JOBS);
  });

  it("trần hàng đợi vẫn là MAX_PENDING_RESET_JOBS: vượt thì bỏ việc", async () => {
    for (let i = 0; i < MAX_PENDING_RESET_JOBS + 20; i++) scheduleCodeRequest(`q${i}@test.local`);
    expect(pendingPasswordResetJobs()).toBe(MAX_PENDING_RESET_JOBS);
    await releaseAll();
    expect(mocks.peak).toBeLessThanOrEqual(MAX_CONCURRENT_RESET_JOBS);
  });
});
