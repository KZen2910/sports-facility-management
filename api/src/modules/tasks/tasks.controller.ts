import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type {
  AssigneeQuery,
  BoardQuery,
  CreateBody,
  DeleteQuery,
  IdParam,
  MoveBody,
  TransitionBody,
  UpdateBody,
} from "./tasks.schema";
import * as read from "./tasks.service";
import * as write from "./tasks.write.service";

// Controller chỉ đọc request (đã qua noStore + requireAuth + requireRole + limiter + validate) và trả
// response. Người thao tác LUÔN là req.user (createdBy từ phiên, BR-01). Mọi response no-store.

const userIdOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};
const idOf = (req: Request): number => (req.validated?.params as IdParam).id;

// GET /api/admin/tasks → { data: { columns (thẻ không mô tả), counts, openTotal, openLimit, doneLimit }, meta }
export const board = async (req: Request, res: Response) => {
  sendJson(res, await read.getBoard(req.validated?.query as BoardQuery), NO_STORE);
};

// GET /api/admin/tasks/assignees → { data: AssigneeItem[] }
export const assignees = async (req: Request, res: Response) => {
  const data = await read.listAssignees(req.validated?.query as AssigneeQuery);
  sendJson(res, { data }, NO_STORE);
};

// GET /api/admin/tasks/:id → { data: TaskView }
export const detail = async (req: Request, res: Response) => {
  sendJson(res, { data: await read.getTask(idOf(req), userIdOf(req)) }, NO_STORE);
};

// POST /api/admin/tasks → 201 { data: TaskView }
export const create = async (req: Request, res: Response) => {
  const data = await write.createTask(req.body as CreateBody, userIdOf(req));
  res.status(201);
  sendJson(res, { data }, NO_STORE);
};

// PATCH /api/admin/tasks/:id → { data: TaskView }
export const update = async (req: Request, res: Response) => {
  const data = await write.updateTask(idOf(req), req.body as UpdateBody, userIdOf(req));
  sendJson(res, { data }, NO_STORE);
};

// POST /api/admin/tasks/:id/move → { data: TaskView }
export const move = async (req: Request, res: Response) => {
  const data = await write.moveTask(idOf(req), req.body as MoveBody, userIdOf(req));
  sendJson(res, { data }, NO_STORE);
};

// DELETE /api/admin/tasks/:id?version= → 204
export const remove = async (req: Request, res: Response) => {
  const { version } = req.validated?.query as DeleteQuery;
  await write.deleteTask(idOf(req), version, userIdOf(req));
  res.status(204).end();
};

// GET /api/staff/tasks → { data: { ASSIGNED, IN_PROGRESS, DONE, doneTotal, doneLimit }, meta }
export const mine = async (req: Request, res: Response) => {
  sendJson(res, await read.getMyTasks(userIdOf(req)), NO_STORE);
};

// POST /api/staff/tasks/:id/transition → { data: TaskView }
export const transition = async (req: Request, res: Response) => {
  const data = await write.transitionTask(idOf(req), req.body as TransitionBody, userIdOf(req));
  sendJson(res, { data }, NO_STORE);
};
