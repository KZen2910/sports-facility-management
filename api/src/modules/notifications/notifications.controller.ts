import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type { IdParams, ListQuery, ReadAllBody } from "./notifications.schema";
import * as service from "./notifications.service";

// Controller chỉ đọc request và trả response; logic và kiểm quyền nằm trong service.

const viewerOf = (req: Request): service.Viewer => {
  if (!req.user) throw unauthorized();
  return { id: req.user.id, role: req.user.role };
};

export const list = async (req: Request, res: Response) => {
  const query = req.validated?.query as ListQuery;
  sendJson(res, { data: await service.list(viewerOf(req), query) }, NO_STORE);
};

export const unreadCount = async (req: Request, res: Response) => {
  sendJson(res, { data: await service.unreadCount(viewerOf(req)) }, NO_STORE);
};

export const markRead = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParams;
  sendJson(res, { data: await service.markRead(viewerOf(req), id) }, NO_STORE);
};

export const markAllRead = async (req: Request, res: Response) => {
  const { upToId } = req.body as ReadAllBody;
  sendJson(res, { data: await service.markAllRead(viewerOf(req), upToId) }, NO_STORE);
};
