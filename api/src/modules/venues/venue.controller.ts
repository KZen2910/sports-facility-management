import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import type { IdParam, StatusInput } from "../../lib/commonSchemas";
import type { CreateVenueInput, ListVenuesQuery, UpdateVenueInput } from "./venue.schema";
import * as venueService from "./venue.service";

// Controller chỉ đọc request đã qua validate và trả response; logic nằm trong service.
// Query / params đã ép kiểu nằm ở req.validated (validate(schema, "query" | "params")).

export const list = async (req: Request, res: Response) => {
  res.json(await venueService.listVenues(req.validated?.query as ListVenuesQuery));
};

export const create = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const venue = await venueService.createVenue(req.body as CreateVenueInput, req.user.id);
  res.status(201).json({ data: venue });
};

export const getById = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  res.json({ data: await venueService.getVenue(id) });
};

export const update = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const { id } = req.validated?.params as IdParam;
  res.json({
    data: await venueService.updateVenue(id, req.body as UpdateVenueInput, req.user.id),
  });
};

export const setStatus = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as IdParam;
  const { isActive } = req.body as StatusInput;
  res.json({ data: await venueService.setVenueStatus(id, isActive) });
};
