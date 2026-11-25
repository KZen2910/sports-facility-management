import net from "node:net";
import tls from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "../../config/envSchema";
import { EMAIL_DISABLED_MESSAGE, MemoryTransport, createMailer } from "./mailer";

// email TC-086, TC-087, TC-088 (unit): chọn transport theo môi trường, tuỳ chọn Nodemailer.

const envOf = (source: Record<string, string>) => {
  const r = parseEnv({
    DATABASE_URL: "mysql://u:p@localhost:3306/db",
    JWT_SECRET: "x".repeat(40) + "-mailer-test-secret",
    TRUST_PROXY: "1",
    INTERNAL_API_KEY: "k".repeat(40) + "-mailer-test-key",
    ...source,
  });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.env;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("email TC-086 – thiếu SMTP_HOST: email tắt, log 1 dòng (design 8.15)", () => {
  it.each(["production", "development"])(
    "%s không SMTP_HOST → null + đúng 1 dòng log",
    (nodeEnv) => {
      const env = envOf({ NODE_ENV: nodeEnv });
      const lines: string[] = [];
      const createTransport = vi.fn();
      const mailer = createMailer(env, { log: (l) => lines.push(l), createTransport });
      expect(mailer).toBeNull();
      expect(lines).toEqual([EMAIL_DISABLED_MESSAGE]);
      expect(lines[0]).toBe("Email đang tắt (thiếu SMTP_HOST)");
      expect(createTransport).not.toHaveBeenCalled();
    },
  );
});

describe("email TC-087 – NODE_ENV=test luôn dùng MemoryTransport, không mở mạng", () => {
  it("có SMTP_HOST=127.0.0.1, SMTP_PORT=1 vẫn là MemoryTransport", async () => {
    const env = envOf({ NODE_ENV: "test", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1" });
    const createTransport = vi.fn();
    const connect = vi.spyOn(net, "connect");
    const tlsConnect = vi.spyOn(tls, "connect");
    const mailer = createMailer(env, { createTransport });
    expect(mailer).toBeInstanceOf(MemoryTransport);
    await mailer?.send({
      from: "a@b.vn",
      to: "c@d.vn",
      subject: "s",
      html: "h",
      text: "t",
      messageId: "<m@b.vn>",
    });
    expect((mailer as MemoryTransport).outbox).toHaveLength(1);
    expect(createTransport).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    expect(tlsConnect).not.toHaveBeenCalled();
  });
});

describe("email TC-088 – tuỳ chọn Nodemailer khi có SMTP_HOST", () => {
  const sendMail = vi.fn(() => Promise.resolve({}));

  it("không USER / PASS: không có auth; timeout 10 giây; pool false", () => {
    const createTransport = vi.fn(() => ({ sendMail }));
    createMailer(envOf({ NODE_ENV: "development", SMTP_HOST: "127.0.0.1" }), {
      createTransport: createTransport as never,
    });
    expect(createTransport).toHaveBeenCalledTimes(1);
    const options = (createTransport.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      host: "127.0.0.1",
      port: 1025,
      secure: false,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
      pool: false,
    });
    expect(options).not.toHaveProperty("auth");
  });

  it("có cả USER / PASS: auth đủ cặp; send chuyển đúng trường, không cc / bcc / replyTo", async () => {
    const createTransport = vi.fn(() => ({ sendMail }));
    const mailer = createMailer(
      envOf({
        NODE_ENV: "development",
        SMTP_HOST: "smtp.example.vn",
        SMTP_PORT: "587",
        SMTP_SECURE: "true",
        SMTP_USER: "u",
        SMTP_PASS: "p",
      }),
      { createTransport: createTransport as never },
    );
    const options = (createTransport.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(options).toMatchObject({ port: 587, secure: true, auth: { user: "u", pass: "p" } });
    await mailer?.send({
      from: "F <f@b.vn>",
      to: "c@d.vn",
      subject: "s",
      html: "h",
      text: "t",
      messageId: "<m@b.vn>",
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: "F <f@b.vn>",
      to: "c@d.vn",
      subject: "s",
      html: "h",
      text: "t",
      messageId: "<m@b.vn>",
    });
  });
});
