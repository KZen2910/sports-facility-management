import type { Request, Response } from "express";
import type { CourtIdParam } from "../bookings/booking.schema";
import type { AvailabilityQuery, ListVenuesQuery, SlugParam } from "./browse.schema";
import * as browseService from "./browse.service";

// Controller chỉ đọc request đã qua validate (req.validated) và trả response; logic ở service.
// Header Cache-Control của response 200 đặt ngay trước res.json (design 2, Q-QA-11): response lỗi
// giữ "no-store" do middleware noStore đặt ở đầu router.

export const PUBLIC_CACHE = "public, max-age=60";
export const NO_STORE = "no-store";

export const sendJson = (res: Response, body: unknown, cache: string) => {
  res.set("Cache-Control", cache);
  res.json(body);
};

export const listSports = async (_req: Request, res: Response) => {
  sendJson(res, await browseService.listSports(), PUBLIC_CACHE);
};

export const listVenues = async (req: Request, res: Response) => {
  const query = req.validated?.query as ListVenuesQuery;
  sendJson(res, await browseService.listVenues(query), PUBLIC_CACHE);
};

export const getVenue = async (req: Request, res: Response) => {
  const { slug } = req.validated?.params as SlugParam;
  sendJson(res, await browseService.getVenueBySlug(slug), PUBLIC_CACHE);
};

export const getAvailability = async (req: Request, res: Response) => {
  const { slug } = req.validated?.params as SlugParam;
  const { date } = req.validated?.query as AvailabilityQuery;
  sendJson(res, await browseService.getAvailability(slug, date), NO_STORE);
};

export const listSitemapVenues = async (_req: Request, res: Response) => {
  sendJson(res, await browseService.listSitemapVenues(), PUBLIC_CACHE);
};

// Ngữ cảnh trang đặt sân: không cache (sân có thể vừa bị ngừng; design booking 2.5)
export const getBookingContext = async (req: Request, res: Response) => {
  const { id } = req.validated?.params as CourtIdParam;
  sendJson(res, await browseService.getBookingContext(id), NO_STORE);
};
