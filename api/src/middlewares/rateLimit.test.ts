import { randomBytes } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  CLIENT_IP_HEADER,
  GLOBAL_USER_LIMIT,
  INTERNAL_BADIP_LIMIT,
  INTERNAL_KEY_HEADER,
  INTERNAL_RENDER_KEY,
  INTERNAL_RENDER_LIMIT,
  clientKey,
  createRateLimiter,
} from "./rateLimit";

// CAO-1: server Next gọi API thay trình duyệt nên req.ip là IP server Next.
// API chỉ đếm theo x-client-ip khi x-internal-key đúng; ngược lại đếm theo req.ip.

// Sinh lúc chạy test, không viết chuỗi giống secret vào code (gitleaks).
const INTERNAL_KEY = randomBytes(32).toString("hex");
const WRONG_KEY = randomBytes(32).toString("hex");

const appWith = (internalApiKey: string | undefined, limit = 1, internalRenderLimit?: number) => {
  const app = express();
  app.set("trust proxy", 0);
  app.get(
    "/ok",
    createRateLimiter({
      windowMs: 60_000,
      limit,
      message: "x",
      internalApiKey,
      internalRenderLimit,
    }),
    (_q, s) => {
      s.json({ ok: true });
    },
  );
  return app;
};

const call = (app: express.Express, headers: Record<string, string> = {}) =>
  request(app).get("/ok").set(headers);

describe("rate limit theo IP người dùng do server Next chuyển tiếp (CAO-1)", () => {
  it("khoá đúng + x-client-ip khác nhau → đếm riêng, A chạm giới hạn không chặn B", async () => {
    const app = appWith(INTERNAL_KEY);
    const a = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: "203.0.113.10" };
    const b = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: "203.0.113.20" };
    expect((await call(app, a)).status).toBe(200);
    expect((await call(app, a)).status).toBe(429);
    expect((await call(app, b)).status).toBe(200);
    // Request không qua Next (đếm theo req.ip) cũng không bị A chặn
    expect((await call(app)).status).toBe(200);
  });

  it("IPv6 cùng subnet /56 bị gom chung (giữ hành vi mặc định của thư viện)", async () => {
    const app = appWith(INTERNAL_KEY);
    const h = (ip: string) => ({ [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: ip });
    expect((await call(app, h("2001:db8:0:1::1"))).status).toBe(200);
    expect((await call(app, h("2001:db8:0:2::1"))).status).toBe(429);
    expect((await call(app, h("2001:db8:1::1"))).status).toBe(200);
  });

  it.each([
    ["khoá sai", { [INTERNAL_KEY_HEADER]: WRONG_KEY }],
    ["khoá ngắn hơn (khác độ dài)", { [INTERNAL_KEY_HEADER]: "abc" }],
    ["thiếu khoá", {}],
  ])("%s → bỏ qua x-client-ip, đếm theo req.ip (giả header không lách được)", async (_n, extra) => {
    const app = appWith(INTERNAL_KEY);
    expect((await call(app, { ...extra, [CLIENT_IP_HEADER]: "198.51.100.1" })).status).toBe(200);
    expect((await call(app, { ...extra, [CLIENT_IP_HEADER]: "198.51.100.2" })).status).toBe(429);
  });

  it("API chưa cấu hình INTERNAL_API_KEY → không tin x-client-ip dù gửi header khoá", async () => {
    const app = appWith(undefined);
    const h = (ip: string) => ({ [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: ip });
    expect((await call(app, h("198.51.100.1"))).status).toBe(200);
    expect((await call(app, h("198.51.100.2"))).status).toBe(429);
  });

  // T-4 (review bảo mật realtime-slots): khoá nội bộ đúng nhưng x-client-ip sai định dạng KHÔNG rơi về
  // req.ip (IP của server Next, chung cho mọi người xem) mà dồn vào khoá riêng "internal-badip"
  it.each(["not-an-ip", "999.1.1.1", "1.1.1.1, 2.2.2.2", ""])(
    "x-client-ip không hợp lệ (%j) → khoá internal-badip, không đụng bộ đếm req.ip",
    async (badIp) => {
      const app = appWith(INTERNAL_KEY);
      const bad = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: badIp };
      expect((await call(app, bad)).status).toBe(200);
      // Lần 2 sai định dạng (giá trị khác cũng vậy): chung một khoá nên hết lượt
      const other = { ...bad, [CLIENT_IP_HEADER]: "lai-sai" };
      expect((await call(app, other)).status).toBe(429);
      // Request không kèm header nào vẫn còn lượt: bộ đếm req.ip chưa bị dùng
      expect((await call(app)).status).toBe(200);
    },
  );

  it("internal-badip có hạn mức riêng thấp hơn mức thường", async () => {
    const app = express();
    app.set("trust proxy", 0);
    app.get(
      "/ok",
      createRateLimiter({
        windowMs: 60_000,
        limit: 5,
        message: "x",
        internalApiKey: INTERNAL_KEY,
        internalBadIpLimit: 2,
      }),
      (_q, s) => {
        s.json({ ok: true });
      },
    );
    const bad = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: "sai" };
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await call(app, bad)).status);
    expect(codes).toEqual([200, 200, 429]);
    expect(INTERNAL_BADIP_LIMIT).toBeLessThan(300);
  });

  it("clientKey: IPv6 gom /56 mặc định, /48 khi được yêu cầu", () => {
    const req = (ip: string) => ({ headers: {}, ip }) as unknown as Parameters<typeof clientKey>[0];
    const a = "2001:db8:1:100::1";
    const b = "2001:db8:1:200::1"; // cùng /48, khác /56
    expect(clientKey(req(a), undefined, 56)).not.toBe(clientKey(req(b), undefined, 56));
    expect(clientKey(req(a), undefined, 48)).toBe(clientKey(req(b), undefined, 48));
    expect(clientKey(req("2001:db8:2:1::1"), undefined, 48)).not.toBe(
      clientKey(req(a), undefined, 48),
    );
  });
});

// ADR-0006, design venue-browse 2.8 (TC-009): request render của server Next (trang ISR, sitemap)
// gửi khoá nội bộ nhưng không gửi IP người dùng → khoá đếm "internal-render", hạn mức riêng.
describe("hạn mức internal-render (TC-009)", () => {
  const keyOf = (
    headers: Record<string, string>,
    { apiKey }: { apiKey: string | undefined } = { apiKey: INTERNAL_KEY },
  ) => {
    let key = "";
    const app = express();
    app.set("trust proxy", 0);
    app.get("/k", (req, res) => {
      key = clientKey(req, apiKey);
      res.end();
    });
    return request(app)
      .get("/k")
      .set(headers)
      .then(() => key);
  };

  it("hạn mức sản phẩm: 300 / 15 phút theo IP, 3000 cho internal-render", () => {
    expect(GLOBAL_USER_LIMIT).toBe(300);
    expect(INTERNAL_RENDER_LIMIT).toBe(3000);
  });

  it("chọn khoá đếm theo khoá nội bộ và x-client-ip", async () => {
    const ok = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY };
    const wrong = { [INTERNAL_KEY_HEADER]: WRONG_KEY };
    const ip = { [CLIENT_IP_HEADER]: "1.2.3.4" };
    expect(await keyOf(ok)).toBe(INTERNAL_RENDER_KEY);
    const reqIp = await keyOf({});
    expect(reqIp).not.toBe(INTERNAL_RENDER_KEY);
    expect(await keyOf(wrong)).toBe(reqIp);
    expect(await keyOf({ ...ok, ...ip })).toBe("1.2.3.4");
    expect(await keyOf(ip)).toBe(reqIp); // không khoá: IP giả bị bỏ qua
    expect(await keyOf(ok, { apiKey: undefined })).toBe(reqIp); // API chưa cấu hình INTERNAL_API_KEY
  });

  it("request thứ 301 của internal-render không bị chặn; thứ 301 theo IP thường bị 429", async () => {
    const app = appWith(INTERNAL_KEY, GLOBAL_USER_LIMIT, INTERNAL_RENDER_LIMIT);
    const internal = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY };
    const user = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY, [CLIENT_IP_HEADER]: "1.2.3.4" };
    const agent = request.agent(app);
    for (let i = 0; i < GLOBAL_USER_LIMIT; i++) {
      expect((await agent.get("/ok").set(internal)).status).toBe(200);
      expect((await agent.get("/ok").set(user)).status).toBe(200);
    }
    expect((await agent.get("/ok").set(internal)).status).toBe(200);
    const blocked = await agent.get("/ok").set(user);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("internal-render cũng bị chặn khi vượt hạn mức riêng (khoá lộ vẫn hữu hạn)", async () => {
    const app = appWith(INTERNAL_KEY, 1, 3);
    const internal = { [INTERNAL_KEY_HEADER]: INTERNAL_KEY };
    for (let i = 0; i < 3; i++) expect((await call(app, internal)).status).toBe(200);
    expect((await call(app, internal)).status).toBe(429);
  });

  it("khoá sai + không IP → đếm theo req.ip với hạn mức thường", async () => {
    const app = appWith(INTERNAL_KEY, 1, 3);
    const wrong = { [INTERNAL_KEY_HEADER]: WRONG_KEY };
    expect((await call(app, wrong)).status).toBe(200);
    expect((await call(app, wrong)).status).toBe(429);
  });

  it("response 429 có Cache-Control: no-store (Q-QA-11)", async () => {
    const app = appWith(INTERNAL_KEY);
    await call(app);
    const res = await call(app);
    expect(res.status).toBe(429);
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("tuỳ chọn keyGenerator (booking TC-105, design booking 2.3)", () => {
  // Giả lập requireAuth bằng header x-test-user; trust proxy 1 để đổi IP bằng X-Forwarded-For
  const appByUser = (limit = 1) => {
    const app = express();
    app.set("trust proxy", 1);
    app.use((req, _res, next) => {
      const id = req.get("x-test-user");
      if (id)
        req.user = { id: Number(id), role: "CUSTOMER", tokenVersion: 0, sessionId: "s".repeat(22) };
      next();
    });
    app.get(
      "/ok",
      createRateLimiter({
        windowMs: 60_000,
        limit,
        message: "x",
        keyGenerator: (req) => `user:${req.user?.id ?? 0}`,
      }),
      (_q, s) => {
        s.json({ ok: true });
      },
    );
    return app;
  };
  const as = (app: express.Express, user: string, ip: string) =>
    request(app).get("/ok").set({ "x-test-user": user, "X-Forwarded-For": ip });

  it("2 tài khoản cùng IP đếm riêng", async () => {
    const app = appByUser();
    expect((await as(app, "1", "203.0.113.1")).status).toBe(200);
    expect((await as(app, "1", "203.0.113.1")).status).toBe(429);
    expect((await as(app, "2", "203.0.113.1")).status).toBe(200);
  });

  it("1 tài khoản đổi IP vẫn đếm chung", async () => {
    const app = appByUser();
    expect((await as(app, "7", "203.0.113.1")).status).toBe(200);
    expect((await as(app, "7", "198.51.100.9")).status).toBe(429);
  });

  it("không truyền keyGenerator → vẫn theo IP như cũ (2 tài khoản cùng IP bị chặn chung)", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.get("/ok", createRateLimiter({ windowMs: 60_000, limit: 1, message: "x" }), (_q, s) => {
      s.json({ ok: true });
    });
    expect((await as(app, "1", "203.0.113.5")).status).toBe(200);
    expect((await as(app, "2", "203.0.113.5")).status).toBe(429);
    expect((await as(app, "2", "203.0.113.6")).status).toBe(200);
  });
});

// my-account TC-074 (design 2.5): requestWasSuccessful – chỉ status được coi là "không thành công"
// mới bị đếm; limiter không truyền tuỳ chọn này giữ mặc định của thư viện (status < 400).
describe("createRateLimiter – requestWasSuccessful (my-account TC-074)", () => {
  const appWithStatus = (
    requestWasSuccessful?: (req: express.Request, res: express.Response) => boolean,
  ) => {
    const app = express();
    app.set("trust proxy", 0);
    app.use(
      createRateLimiter({
        windowMs: 60_000,
        limit: 2,
        message: "x",
        skipSuccessfulRequests: true,
        requestWasSuccessful,
        internalApiKey: undefined,
      }),
    );
    app.get("/s/:code", (req, res) => {
      res.status(Number(req.params["code"])).end();
    });
    return app;
  };
  const hit = (app: express.Express, code: number) => request(app).get(`/s/${code}`);

  it("chỉ đếm 422: 400, 409, 204 không bị đếm; 422 thứ 3 bị chặn", async () => {
    const app = appWithStatus((_req, res) => res.statusCode !== 422);
    for (const code of [400, 400, 409, 204, 400]) expect((await hit(app, code)).status).toBe(code);
    expect((await hit(app, 422)).status).toBe(422);
    expect((await hit(app, 422)).status).toBe(422);
    expect((await hit(app, 204)).status).toBe(429);
  });

  it("không truyền requestWasSuccessful → mặc định: mọi status >= 400 bị đếm", async () => {
    const app = appWithStatus();
    expect((await hit(app, 400)).status).toBe(400);
    expect((await hit(app, 204)).status).toBe(204);
    expect((await hit(app, 409)).status).toBe(409);
    expect((await hit(app, 204)).status).toBe(429);
  });
});
