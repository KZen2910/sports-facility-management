import type { Request, Response } from "express";
import type { IdParam } from "../../lib/commonSchemas";
import type { CopyCourtsInput, CopyDaysInput, DayParam, SaveDayInput } from "./pricing.schema";
import * as pricingService from "./pricing.service";

// Controller chỉ đọc request đã qua validate và trả response; logic nằm trong service.
// :id là mã sân con (router gắn tại /api/admin/courts/:id/price-rules, mergeParams).

export const get = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  res.json({ data: await pricingService.getPricing(id) });
};

export const saveDay = async (req: Request, res: Response) => {
  const { id, dayOfWeek } = req.validated?.params as DayParam;
  const { rules } = req.body as SaveDayInput;
  res.json({ data: await pricingService.saveDay(id, dayOfWeek, rules) });
};

export const copyDays = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  const { fromDay, toDays } = req.body as CopyDaysInput;
  res.json({ data: await pricingService.copyDays(id, fromDay, toDays) });
};

export const listCopyTargets = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  res.json({ data: await pricingService.listCopyTargets(id) });
};

export const copyToCourts = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  const { targetCourtIds } = req.body as CopyCourtsInput;
  res.json({ data: await pricingService.copyToCourts(id, targetCourtIds) });
};
