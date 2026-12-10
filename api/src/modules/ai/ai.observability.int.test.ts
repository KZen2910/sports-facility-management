import Anthropic from "@anthropic-ai/sdk";
import type { ErrorEvent } from "@sentry/node";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { setErrorReporter } from "../../lib/errorReporter";
import { captureLogs } from "../../lib/logger";
import { scrubEvent } from "../../lib/sentry";
import { errorHandler } from "../../middlewares/errorHandler";
import {
  type AiWorld,
  TOMORROW,
  aiWorld,
  createHarness,
  freezeNow,
} from "../../../test/aiFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { createAiRouter } from "./ai.routes";
import { textStep, toolUseBlock, toolUseStep } from "./model/fake";

// Nhật ký, quyền riêng tư, Sentry (TC-107..110, BR-11). Cần MySQL test. KHÔNG gọi Anthropic thật.
const SECRET = "MA-BI-MAT-12345";
const QUESTION = `${SECRET} email an@example.com số 0901234567 tìm sân tối mai`;
const REPLY = `Câu trả lời riêng ${SECRET} nè`;
let w: AiWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
});
beforeEach(async () => {
  freezeNow();
  await prisma.aiUsageDay.deleteMany({});
  w = await aiWorld();
});
afterEach(async () => {
  vi.useRealTimers();
  setErrorReporter(undefined);
  await prisma.aiUsageDay.deleteMany({});
  await cleanupVenueData();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const LOG_KEYS = [
  "audience",
  "costMicroUsd",
  "cacheReadTokens",
  "cacheWriteTokens",
  "errorCode",
  "event",
  "inputTokens",
  "level",
  "ms",
  "msg",
  "outputTokens",
  "pid",
  "hostname",
  "rounds",
  "stopReason",
  "time",
  "tools",
];

describe("TC-107 mỗi lượt đúng 1 dòng log siêu dữ liệu", () => {
  it("chỉ có audience, tools, rounds, stopReason, token, costMicroUsd, errorCode, ms; không có nội dung", async () => {
    const logs = captureLogs();
    const h = createHarness({
      script: [
        toolUseStep([
          toolUseBlock("tim_san", { ngay: TOMORROW, khu_vuc: `${w.area} ${SECRET}`.slice(0, 100) }),
        ]),
        textStep(REPLY, { usage: { input: 1200, output: 80, cacheRead: 900, cacheWrite: 0 } }),
      ],
    });
    const res = await h.ask(w.an.cookie, QUESTION);
    const lines = [...logs.lines];
    const entries = logs.entries();
    logs.stop();
    expect(res.status).toBe(200);

    const turns = entries.filter((e) => e["event"] === "ai.turn");
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({
      event: "ai.turn",
      audience: "customer",
      tools: ["tim_san"],
      rounds: 2,
      stopReason: "end_turn",
      inputTokens: 1300, // 100 (lượt tool) + 1200
      outputTokens: 130,
      cacheReadTokens: 900,
      cacheWriteTokens: 0,
    });
    expect(typeof turns[0]?.["costMicroUsd"]).toBe("number");
    expect(typeof turns[0]?.["ms"]).toBe("number");
    expect(Object.keys(turns[0] ?? {}).filter((k) => !LOG_KEYS.includes(k))).toEqual([]);

    // không dòng log nào chứa câu hỏi, câu trả lời, tham số tool, email, SĐT, userId, khoá
    const text = lines.join("\n");
    for (const forbidden of [
      SECRET,
      "an@example.com",
      "0901234567",
      w.an.user.email,
      REPLY,
      w.area,
    ]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
    expect(text).not.toMatch(/"userId"|"user_id"|"messages"|"text"/);
  });

  it("vãng lai: audience guest, không có định danh", async () => {
    const logs = captureLogs();
    const h = createHarness({ script: [textStep(REPLY)] });
    await h.ask(undefined, QUESTION);
    const turn = logs.entries().find((e) => e["event"] === "ai.turn");
    logs.stop();
    expect(turn).toMatchObject({ audience: "guest", tools: [], rounds: 1 });
  });
});

describe("TC-108 lỗi upstream không ghi thông điệp gốc của SDK", () => {
  it("AuthenticationError / RateLimitError có message chứa khoá + nội dung: log chỉ có tên lớp và mã", async () => {
    const leak = `sk-ant-api03-KHOA-BI-MAT ${SECRET}`;
    const mk = (status: number) =>
      Anthropic.APIError.generate(
        status,
        { type: "error", error: { type: "x", message: leak } },
        leak,
        new Headers(),
      );
    for (const status of [401, 429, 500]) {
      const logs = captureLogs();
      const h = createHarness({ script: [{ throws: mk(status) }] });
      const res = await h.ask(w.an.cookie, QUESTION);
      const text = logs.lines.join("\n");
      logs.stop();
      expect(res.status).toBe(503);
      expect(JSON.stringify(res.body)).not.toContain("sk-ant");
      expect(text).not.toContain("sk-ant");
      expect(text).not.toContain(SECRET);
      expect(text).not.toContain(w.an.user.email);
      expect(text).toContain(
        status === 401 ? "AI_AUTH" : status === 429 ? "AI_RATE_LIMIT" : "AI_API_500",
      );
    }
  });
});

describe("TC-109 không lưu nội dung hội thoại ở DB", () => {
  it("sau nhiều lượt hỏi, không cột chữ nào của DB chứa nội dung; ai_usage_days chỉ có số và không có FK", async () => {
    const h = createHarness({
      script: [
        toolUseStep([toolUseBlock("chinh_sach", { chu_de: "huy_don" })]),
        textStep(REPLY),
        textStep(REPLY),
      ],
    });
    await h.ask(w.an.cookie, QUESTION);
    await h.ask(undefined, QUESTION);

    const columns = await prisma.$queryRaw<Array<{ t: string; c: string }>>`
      SELECT table_name AS t, column_name AS c FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND data_type IN ('varchar', 'char', 'text', 'mediumtext', 'longtext', 'json')`;
    expect(columns.length).toBeGreaterThan(10);
    for (const { t, c } of columns) {
      const rows = await prisma.$queryRawUnsafe<Array<{ n: bigint | number }>>(
        `SELECT COUNT(*) AS n FROM \`${t}\` WHERE \`${c}\` LIKE ?`,
        `%${SECRET}%`,
      );
      expect(Number(rows[0]?.n ?? 0), `${t}.${c}`).toBe(0);
    }

    const usageColumns = await prisma.$queryRaw<Array<{ c: string; d: string }>>`
      SELECT column_name AS c, data_type AS d FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'ai_usage_days'`;
    expect(usageColumns.map((x) => x.c).sort()).toEqual(
      [
        "cache_read_tokens",
        "cache_write_tokens",
        "cost_micro_usd",
        "day",
        "guest_cost_micro_usd",
        "input_tokens",
        "output_tokens",
        "turns",
        "updated_at",
      ].sort(),
    );
    expect(usageColumns.filter((x) => ["varchar", "text", "json"].includes(x.d))).toEqual([]);
    const fks = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM information_schema.key_column_usage
      WHERE table_schema = DATABASE() AND table_name = 'ai_usage_days'
        AND referenced_table_name IS NOT NULL`;
    expect(Number(fks[0]?.n)).toBe(0);
  });
});

describe("TC-110 Sentry không chứa câu hỏi", () => {
  it("lỗi 500 trong /ask: reporter nhận lỗi không có body; scrubEvent xoá request.data và query", async () => {
    const reported: unknown[] = [];
    setErrorReporter((err) => reported.push(err));
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use(
      "/api/ai",
      createAiRouter({
        service: {
          status: () => Promise.reject(new Error("không dùng")),
          ask: () => Promise.reject(new Error("Lỗi giả trong service")),
        },
      }),
    );
    app.use(errorHandler);
    const res = await request(app)
      .post("/api/ai/ask")
      .send({ messages: [{ role: "user", text: QUESTION }] });
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(reported).toHaveLength(1);
    const err = reported[0] as Error;
    expect(`${err.message}\n${err.stack ?? ""}`).not.toContain(SECRET);

    // beforeSend (lib/sentry.scrubEvent): body, query, cookie bị xoá khỏi event
    const event = {
      request: {
        url: `http://localhost/api/ai/ask?q=${SECRET}`,
        data: { messages: [{ role: "user", text: QUESTION }] },
        query_string: `q=${SECRET}`,
        cookies: { access_token: "x" },
        headers: { cookie: "access_token=x", "content-type": "application/json" },
      },
    } as unknown as ErrorEvent;
    const scrubbed = scrubEvent(event);
    expect(JSON.stringify(scrubbed)).not.toContain(SECRET);
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.url).toBe("http://localhost/api/ai/ask");
  });
});
