// @vitest-environment jsdom
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { BOOKING_STATUS_KEY, targetsId } from "./keys";

// ux-power T-4: bảng chi tiết chỉ chặn Esc khi mutation đang chờ thuộc đúng đơn đang mở.

const pending = (client: QueryClient, variables: unknown) =>
  void new MutationObserver<never, Error, unknown>(client, {
    mutationKey: [...BOOKING_STATUS_KEY, "cancel-undo"],
    mutationFn: () => new Promise<never>(() => undefined),
  })
    .mutate(variables)
    .catch(() => undefined);

describe("targetsId (T-4)", () => {
  it("chỉ đếm mutation đang chờ của đúng đơn; đơn khác, thiếu biến, id null thì không", () => {
    const client = new QueryClient();
    const count = (id: number | null) =>
      client.isMutating({
        mutationKey: BOOKING_STATUS_KEY,
        predicate: targetsId("bookingId", id),
      });
    pending(client, { bookingId: 999 });
    expect(count(123)).toBe(0);
    expect(count(999)).toBe(1);
    pending(client, { bookingId: 123, eventId: 1 });
    pending(client, "không phải object");
    expect(count(123)).toBe(1);
    expect(count(null)).toBe(0);
  });
});
