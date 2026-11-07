import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError } from "../lib/errors";
import { validate } from "./validate";

// TC-064: validate theo nguồn (body / query / params)

const schema = z.object({
  id: z.coerce.number().int().positive("Mã không hợp lệ"),
  page: z.coerce.number().int().min(1).default(1),
});

const run = (source: "body" | "query" | "params" | undefined, req: Partial<Request>) => {
  const next = vi.fn<(err?: unknown) => void>();
  const request = req as Request;
  const mw = source === undefined ? validate(schema) : validate(schema, source);
  mw(request, {} as Response, next as NextFunction);
  return { next, request };
};

describe("validate", () => {
  it("mặc định là body: gán lại req.body đã parse, bỏ trường lạ", () => {
    const { next, request } = run(undefined, { body: { id: "5", role: "ADMIN" } });
    expect(next).toHaveBeenCalledWith();
    expect(request.body).toEqual({ id: 5, page: 1 });
    expect(request.validated).toBeUndefined();
  });

  it("query: kết quả nằm ở req.validated.query, không đụng req.query / req.body", () => {
    const query = { id: "7", page: "2", extra: "x" };
    const { next, request } = run("query", { query, body: undefined });
    expect(next).toHaveBeenCalledWith();
    expect(request.validated?.query).toEqual({ id: 7, page: 2 });
    expect(request.query).toBe(query);
    expect(request.body).toBeUndefined();
  });

  it("params: kết quả nằm ở req.validated.params, giữ phần query đã validate trước đó", () => {
    const { next, request } = run("params", {
      params: { id: "3" },
      validated: { query: { q: "a" } },
    });
    expect(next).toHaveBeenCalledWith();
    expect(request.validated).toEqual({ query: { q: "a" }, params: { id: 3, page: 1 } });
  });

  it.each(["query", "params", "body"] as const)(
    "%s sai → next(400 BAD_REQUEST) có details theo trường",
    (source) => {
      const { next, request } = run(source, { [source]: { id: "abc" } });
      const err = next.mock.calls[0]?.[0];
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({
        status: 400,
        code: "BAD_REQUEST",
        details: [{ field: "id", message: expect.any(String) }],
      });
      expect(request.validated).toBeUndefined();
    },
  );
});
