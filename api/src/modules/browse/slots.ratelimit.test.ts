import type { Request } from "express";
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { PublicHub } from "../../lib/realtime/public-hub";
import {
  AVAILABILITY_MAX_INFLIGHT,
  SLOTS_GRID_LIMIT_VALUE,
  SLOTS_STREAM_LIMIT_VALUE,
  createInflightGate,
  slotsKey,
  slotsPathKind,
  withSlotsIpLimit,
} from "./slots.rateLimit";

const req = (method: string, path: string) =>
  ({ method, path }) as Pick<Request, "method" | "path">;

describe("slots.rateLimit", () => {
  it("realtime-slots TC-F04: GET lưới / luồng khớp đúng bộ đếm, không phân biệt hoa thường, chấp nhận / cuối", () => {
    expect(slotsPathKind(req("GET", "/venues/a/availability"))).toBe("grid");
    expect(slotsPathKind(req("GET", "/venues/a/availability/"))).toBe("grid");
    expect(slotsPathKind(req("GET", "/VENUES/a/Availability"))).toBe("grid");
    expect(slotsPathKind(req("GET", "/venues/a/availability/stream"))).toBe("stream");
    expect(slotsPathKind(req("GET", "/Venues/Anh-Duong/availability/STREAM/"))).toBe("stream");
  });

  it("realtime-slots TC-F05: đường dẫn / phương thức khác giữ mức chung", () => {
    expect(slotsPathKind(req("POST", "/venues/a/availability"))).toBeNull();
    expect(slotsPathKind(req("HEAD", "/venues/a/availability/stream"))).toBeNull();
    expect(slotsPathKind(req("GET", "/venues/a/availability/extra"))).toBeNull();
    expect(slotsPathKind(req("GET", "/venues/a/availability/stream/x"))).toBeNull();
    expect(slotsPathKind(req("GET", "/venues"))).toBeNull();
    expect(slotsPathKind(req("GET", "/venues/a"))).toBeNull();
    expect(slotsPathKind(req("GET", "/venues/a/b/availability"))).toBeNull();
  });

  it("realtime-slots TC-F04, TC-F05: withSlotsIpLimit chuyển đúng handler", () => {
    const hits: string[] = [];
    const mark = (name: string) => () => {
      hits.push(name);
    };
    const handler = withSlotsIpLimit(mark("chung"), mark("lưới"), mark("luồng"));
    const run = (method: string, path: string) =>
      handler({ method, path } as Request, {} as never, (() => undefined) as never);
    run("GET", "/venues/a/availability");
    run("GET", "/venues/a/availability/stream");
    run("GET", "/venues/a");
    run("POST", "/bookings");
    expect(hits).toEqual(["lưới", "luồng", "chung", "chung"]);
  });

  it("realtime-slots TC-F10: hạn mức thật 1500 / 15 phút và 60 / phút", () => {
    expect(SLOTS_GRID_LIMIT_VALUE).toBe(1500);
    expect(SLOTS_STREAM_LIMIT_VALUE).toBe(60);
  });

  it("realtime-slots TB: khoá lưới / luồng gom IPv6 theo /48; trần IP của publicHub dùng cùng khoá", () => {
    const req = (ip: string) => ({ headers: {}, ip }) as unknown as Request;
    const a = req("2001:db8:1:100::1");
    const b = req("2001:db8:1:200::7"); // cùng /48, khác /56
    const other = req("2001:db8:2:100::1"); // /48 khác
    expect(slotsKey(a)).toBe(slotsKey(b));
    expect(slotsKey(a)).not.toBe(slotsKey(other));
    expect(slotsKey(req("203.0.113.5"))).not.toBe(slotsKey(req("203.0.113.6")));

    const hub = new PublicHub();
    hub.configure({ maxPerIp: 1 });
    const sink = {
      write: () => true,
      end: () => undefined,
      destroy: () => undefined,
      writableLength: 0,
      writableEnded: false,
      destroyed: false,
    };
    hub.add(sink, { topic: 1, ipKey: slotsKey(a) });
    expect(hub.canAdmit(slotsKey(b))).toBe(false);
    expect(hub.canAdmit(slotsKey(other))).toBe(true);
    hub.shutdown();
  });
});

describe("realtime-slots trần toàn tiến trình cho GET /availability", () => {
  const fakeRes = () => new EventEmitter() as unknown as import("express").Response;
  const run = (gate: ReturnType<typeof createInflightGate>, res: import("express").Response) => {
    const calls: unknown[] = [];
    gate({} as Request, res, ((err?: unknown) => calls.push(err)) as never);
    return calls;
  };

  it("vượt trần thì next(503 SERVER_BUSY), trả chỗ khi response đóng, trả chỗ đúng một lần", () => {
    expect(AVAILABILITY_MAX_INFLIGHT).toBe(100);
    const gate = createInflightGate(2);
    const [r1, r2, r3] = [fakeRes(), fakeRes(), fakeRes()];
    expect(run(gate, r1)).toEqual([undefined]);
    expect(run(gate, r2)).toEqual([undefined]);
    expect(gate.inflight()).toBe(2);
    const rejected = run(gate, r3);
    expect(rejected[0]).toMatchObject({ status: 503, code: "SERVER_BUSY" });
    expect(gate.inflight()).toBe(2);
    // finish rồi close cùng một response: chỉ trả một chỗ
    (r1 as unknown as EventEmitter).emit("finish");
    (r1 as unknown as EventEmitter).emit("close");
    expect(gate.inflight()).toBe(1);
    expect(run(gate, fakeRes())).toEqual([undefined]);
    // client ngắt (chỉ có close) cũng trả chỗ
    (r2 as unknown as EventEmitter).emit("close");
    expect(gate.inflight()).toBe(1);
  });
});
