import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type {
  CreateBody,
  DeleteQuery,
  ListQuery,
  NoExpenseInput,
  UpdateBody,
} from "./expenses.schema";
import * as service from "./expenses.service";

// Controller chỉ đọc request đã qua noStore → requireAuth → requireRole(ADMIN) → (demoGuard) → validate
// và trả response. Logic ở service.

const userIdOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};

// :id đã qua validate(expenseIdParamSchema, "params")
const idOf = (req: Request): number => (req.validated?.params as { id: number }).id;

export const list = async (req: Request, res: Response) => {
  const now = new Date();
  const data = await service.getExpenses(req.validated?.query as ListQuery, now, userIdOf(req));
  sendJson(res, { data, meta: { serverTime: now.toISOString() } }, NO_STORE);
};

export const create = async (req: Request, res: Response) => {
  const data = await service.createExpense(req.body as CreateBody, userIdOf(req));
  res.status(201).json({ data });
};

export const update = async (req: Request, res: Response) => {
  const data = await service.updateExpense(idOf(req), req.body as UpdateBody, userIdOf(req));
  res.json({ data });
};

export const remove = async (req: Request, res: Response) => {
  await service.deleteExpense(idOf(req), req.validated?.query as DeleteQuery, userIdOf(req));
  res.status(204).end();
};

export const markNoExpense = async (req: Request, res: Response) => {
  const data = await service.markNoExpense(req.body as NoExpenseInput, userIdOf(req));
  res.json({ data });
};

export const unmarkNoExpense = async (req: Request, res: Response) => {
  await service.unmarkNoExpense(req.validated?.query as NoExpenseInput, userIdOf(req));
  res.status(204).end();
};
