import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MailTransport, MemoryTransport, type OutgoingMail } from "./mailer";
import { LOCAL_TIMEOUT_CODE, isPermanentError, sendWithRetry } from "./retry";

// email TC-056..TC-059 (unit, fake timers): thời điểm thử lại 30 giây → 2 phút, timeout 10 giây,
// phân loại lỗi vĩnh viễn / tạm thời [Q-QA-07], Message-ID giữ nguyên giữa các lần thử.

const mail: OutgoingMail = {
  from: "a@b.vn",
  to: "c@d.vn",
  subject: "s",
  html: "h",
  text: "t",
  messageId: "<email-x-1-abc@b.vn>",
};

// Transport giả: mỗi lần gọi lấy hành vi kế tiếp trong danh sách ("ok" | lỗi | "hang")
const scripted = (steps: Array<"ok" | "hang" | object>) => {
  const calls: Array<{ at: number; mail: OutgoingMail }> = [];
  const transport: MailTransport = {
    send: (m) => {
      calls.push({ at: Date.now(), mail: m });
      const i = calls.length - 1;
      const step = i < steps.length ? steps[i] : "ok";
      if (step === "ok") return Promise.resolve();
      if (step === "hang") return new Promise<void>(() => undefined);
      return Promise.reject(step);
    },
  };
  return { transport, calls };
};

const T0 = new Date("2026-11-25T03:15:00.000Z").getTime();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
});

const ECONN = { code: "ECONNECTION" };

describe("email TC-056 – thử lại 30 giây rồi 2 phút", () => {
  it("lỗi, lỗi, thành công: lần 2 đúng mốc 30 s, lần 3 đúng mốc +2 phút; attempts=3", async () => {
    const { transport, calls } = scripted([ECONN, ECONN, "ok"]);
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    expect((calls[1]?.at ?? 0) - T0).toBe(30_000);
    await vi.advanceTimersByTimeAsync(119_999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(3);
    expect((calls[2]?.at ?? 0) - T0).toBe(150_000);
    await expect(done).resolves.toEqual({ ok: true, attempts: 3 });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls).toHaveLength(3); // không có lần 4
  });

  it("lỗi rồi thành công: attempts=2", async () => {
    const { transport, calls } = scripted([ECONN, "ok"]);
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(done).resolves.toEqual({ ok: true, attempts: 2 });
    expect(calls).toHaveLength(2);
  });

  it("luôn lỗi tạm thời: 3 lần rồi failed, gọi onAttemptFailed mỗi lần", async () => {
    const { transport, calls } = scripted([ECONN, ECONN, ECONN, "ok"]);
    const failed: Array<number | null> = [];
    const done = sendWithRetry(transport, mail, {
      onAttemptFailed: (i) => failed.push(i.retryInMs),
    });
    await vi.advanceTimersByTimeAsync(150_000);
    await expect(done).resolves.toEqual({
      ok: false,
      attempts: 3,
      errorCode: "ECONNECTION",
      outcomeUnknown: false,
    });
    expect(calls).toHaveLength(3);
    expect(failed).toEqual([30_000, 120_000, null]);
  });
});

describe("email TC-057 – lỗi vĩnh viễn / tạm thời [Q-QA-07]", () => {
  it.each([
    [{ responseCode: 550 }, "550"],
    [{ responseCode: 553 }, "553"],
    [{ responseCode: 554 }, "554"],
    [{ code: "EENVELOPE" }, "EENVELOPE"],
    [{ code: "EAUTH", responseCode: 535 }, "535"],
    [{ code: "EAUTH" }, "EAUTH"],
  ])("vĩnh viễn %j → 1 lần, error=%s", async (err, code) => {
    expect(isPermanentError(err)).toBe(true);
    const { transport, calls } = scripted([err, "ok"]);
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await expect(done).resolves.toEqual({
      ok: false,
      attempts: 1,
      errorCode: code,
      outcomeUnknown: false,
    });
    expect(calls).toHaveLength(1);
  });

  it.each([
    { responseCode: 421 },
    { responseCode: 450 },
    { responseCode: 451 },
    { code: "ECONNECTION" },
    { code: "ETIMEDOUT" },
    { code: "ESOCKET" },
    { code: "EDNS" },
    new Error("lỗi lạ không mã"),
    "x",
    undefined,
  ])("tạm thời %j → thử đủ 3 lần", async (err) => {
    expect(isPermanentError(err)).toBe(false);
    const { transport, calls } = scripted([err as object, err as object, err as object]);
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(150_000);
    const result = await done;
    expect(result).toMatchObject({ ok: false, attempts: 3 });
    expect(calls).toHaveLength(3);
  });
});

describe("email TC-058 – timeout 10 giây mỗi lần gửi (BUG-01: hết giờ thì không thử lại)", () => {
  it("transport treo: 9.999 ms chưa lỗi, 10.000 ms → ETIMEOUT_LOCAL, failed ngay, không thử lại", async () => {
    const { transport, calls } = scripted(["hang", "ok", "ok"]);
    const failed: Array<{ errorCode: string; retryInMs: number | null }> = [];
    let settled = false;
    const done = sendWithRetry(transport, mail, {
      onAttemptFailed: (i) => failed.push({ errorCode: i.errorCode, retryInMs: i.retryInMs }),
    }).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(failed).toEqual([]);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toEqual([{ errorCode: LOCAL_TIMEOUT_CODE, retryInMs: null }]);
    await expect(done).resolves.toEqual({
      ok: false,
      attempts: 1,
      errorCode: LOCAL_TIMEOUT_CODE,
      outcomeUnknown: true,
    });
    // không có lần 2 ở +30 giây, lần 3 ở +2 phút
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls).toHaveLength(1);
  });

  it("lỗi ETIMEDOUT do Nodemailer tự báo vẫn là tạm thời (thử lại)", async () => {
    const { transport, calls } = scripted([{ code: "ETIMEDOUT" }, "ok"]);
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(done).resolves.toEqual({ ok: true, attempts: 2 });
    expect(calls).toHaveLength(2);
  });

  it("transport ném lỗi ĐỒNG BỘ → coi là lỗi tạm thời, không ném ra ngoài", async () => {
    let n = 0;
    const transport: MailTransport = {
      send: () => {
        n++;
        if (n < 2) throw new Error("sync");
        return Promise.resolve();
      },
    };
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(done).resolves.toEqual({ ok: true, attempts: 2 });
  });
});

describe("email TC-059 – Message-ID cố định giữa các lần thử", () => {
  it("lần 1 lỗi, lần 2 thành công: cùng mail / Message-ID", async () => {
    const { transport, calls } = scripted([ECONN, "ok"]);
    const done = sendWithRetry(transport, mail);
    await vi.advanceTimersByTimeAsync(30_000);
    await done;
    expect(calls.map((c) => c.mail.messageId)).toEqual([mail.messageId, mail.messageId]);
  });
});

describe("email TC-062 – BUG-01: SMTP chậm hơn timeout nhưng vẫn giao → chỉ 1 thư", () => {
  it("lần 1 xong SAU timeout của mình: không gửi lần 2, outbox đúng 1 thư", async () => {
    vi.useRealTimers();
    const memory = new MemoryTransport();
    // lần 1 xong sau 150 ms (timeout 100 ms), lần sau xong ngay – như cách QA tái hiện BUG-01
    memory.behavior = (_m, attempt) =>
      attempt === 1 ? new Promise<void>((r) => setTimeout(r, 150)) : undefined;
    const result = await sendWithRetry(memory, mail, { timeoutMs: 100, delays: [50, 50] });
    await new Promise((r) => setTimeout(r, 300));
    expect(result).toEqual({
      ok: false,
      attempts: 1,
      errorCode: LOCAL_TIMEOUT_CODE,
      outcomeUnknown: true,
    });
    expect(memory.calls).toHaveLength(1);
    expect(memory.outbox).toHaveLength(1);
  });
});
