import type { Request } from "express";
import { describe, expect, it } from "vitest";
import {
  SLOTS_GRID_LIMIT_VALUE,
  SLOTS_STREAM_LIMIT_VALUE,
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
});
