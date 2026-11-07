import type { Request, Response } from "express";
import type { IdParam, StatusInput } from "../../lib/commonSchemas";
import type { SportInput } from "./sport.schema";
import * as sportService from "./sport.service";

// Controller chỉ đọc request đã qua validate và trả response; logic nằm trong service.
// req.validated.params đã được validate(idParamSchema, "params") ép kiểu.

export const list = async (_req: Request, res: Response) => {
  res.json({ data: await sportService.listSports() });
};

export const create = async (req: Request, res: Response) => {
  const sport = await sportService.createSport(req.body as SportInput);
  res.status(201).json({ data: sport });
};

export const update = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  res.json({ data: await sportService.updateSport(id, req.body as SportInput) });
};

export const setStatus = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  const { isActive } = req.body as StatusInput;
  res.json({ data: await sportService.setSportStatus(id, isActive) });
};
