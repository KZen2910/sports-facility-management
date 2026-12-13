import net from "node:net";
import tls from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "../../config/envSchema";
import {
  EMAIL_DISABLED_MESSAGE,
  MemoryTransport,
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_GREETING_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
  createMailer,
} from "./mailer";
import { SEND_TIMEOUT_MS } from "./retry";

// email TC-086, TC-087, TC-088 (unit): chọn transport theo môi trường, tuỳ chọn Nodemailer.

const envOf = (source: Record<string, string>) => {
  const r = parseEnv({
    DATABASE_URL: "mysql://u:p@localhost:3306/db",
    JWT_SECRET: "x".repeat(40) + "-mailer-test-secret",
    TRUST_PROXY: "1",
    INTERNAL_API_KEY: "k".repeat(40) + "-mailer-test-key",
    CHECKIN_QR_SECRET: "q".repeat(40) + "-mailer-test-qr",
    PASSWORD_RESET_SECRET: "r".repeat(40) + "-mailer-test-reset",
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

  it("không USER / PASS: không có auth; timeout 5 / 5 / 8 giây; pool false; dev không ép TLS", () => {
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
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 8_000,
      pool: false,
    });
    expect(options).not.toHaveProperty("auth");
    expect(options).not.toHaveProperty("requireTLS");
    expect(options).not.toHaveProperty("tls");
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

describe("email TC-088b – timeout từng giai đoạn nhỏ hơn timeout tổng (BUG-01)", () => {
  it("connection / greeting / socket đều < SEND_TIMEOUT_MS", () => {
    for (const ms of [
      SMTP_CONNECTION_TIMEOUT_MS,
      SMTP_GREETING_TIMEOUT_MS,
      SMTP_SOCKET_TIMEOUT_MS,
    ]) {
      expect(ms).toBeLessThan(SEND_TIMEOUT_MS);
    }
    expect(SEND_TIMEOUT_MS).toBe(10_000);
  });
});

describe("email TC-088c – production bắt buộc TLS ≥ 1.2 (M-1)", () => {
  const sendMail = vi.fn(() => Promise.resolve({}));
  const prod = (secure: "true" | "false") =>
    envOf({
      NODE_ENV: "production",
      SMTP_HOST: "smtp.example.vn",
      SMTP_PORT: secure === "true" ? "465" : "587",
      SMTP_SECURE: secure,
      SMTP_USER: "u",
      SMTP_PASS: "p",
      SMTP_FROM: "Sân <no-reply@example.vn>",
      WEB_URL: "https://sfm.example.vn",
    });
  const optionsOf = (secure: "true" | "false") => {
    const createTransport = vi.fn(() => ({ sendMail }));
    createMailer(prod(secure), { createTransport: createTransport as never });
    return (createTransport.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
  };

  it("SMTP_SECURE=false (587): requireTLS true (STARTTLS bắt buộc), minVersion TLSv1.2", () => {
    const options = optionsOf("false");
    expect(options).toMatchObject({
      secure: false,
      requireTLS: true,
      tls: { minVersion: "TLSv1.2" },
    });
  });

  it("SMTP_SECURE=true (465): requireTLS false (đã TLS từ đầu), minVersion TLSv1.2", () => {
    const options = optionsOf("true");
    expect(options).toMatchObject({
      secure: true,
      requireTLS: false,
      tls: { minVersion: "TLSv1.2" },
    });
  });

  it("không bao giờ tắt kiểm chứng chỉ", () => {
    for (const secure of ["true", "false"] as const) {
      const tlsOptions = optionsOf(secure)["tls"] as Record<string, unknown>;
      expect(tlsOptions).not.toHaveProperty("rejectUnauthorized");
    }
  });
});
