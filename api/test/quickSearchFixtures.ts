import request from "supertest";
import { app } from "../src/app";

// Gọi GET /api/quick-search (ux-power PR-2). `extra` = tham số lạ để test bỏ qua.
export const qs = (
  cookie: string | undefined,
  q?: unknown,
  extra: Record<string, unknown> = {},
) => {
  const req = request(app)
    .get("/api/quick-search")
    .query({ ...(q === undefined ? {} : { q }), ...extra });
  if (cookie) req.set("Cookie", cookie);
  return req;
};

export type QsGroup<T = Record<string, unknown>> = { items: T[]; hasMore: boolean };
export const idsOf = (g: QsGroup<{ id: number }> | null | undefined): number[] =>
  (g?.items ?? []).map((x) => x.id);
