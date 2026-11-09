import type { Request, Response } from "express";
import type { IdParam, StatusInput } from "../../lib/commonSchemas";
import type { CourtInput } from "./court.schema";
import * as courtService from "./court.service";

// Controller chỉ đọc request đã qua validate và trả response; logic nằm trong service.

// POST /api/admin/venues/:id/courts – :id là mã cụm sân (route nằm trong venue.routes.ts)
export const create = async (req: Request, res: Response) => {
  const { id: venueId } = req.validated?.params as IdParam;
  const court = await courtService.createCourt(venueId, req.body as CourtInput);
  res.status(201).json({ data: court });
};

export const update = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  res.json({ data: await courtService.updateCourt(id, req.body as CourtInput) });
};

export const setStatus = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  const { isActive } = req.body as StatusInput;
  res.json({ data: await courtService.setCourtStatus(id, isActive) });
};
