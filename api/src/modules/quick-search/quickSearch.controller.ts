import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import type { QuickSearchQuery } from "./quickSearch.schema";
import * as quickSearchService from "./quickSearch.service";

// Controller chỉ đọc request và trả response. Vai trò và cụm được gán lấy từ req.user + DB (service),
// không từ query: client chỉ gửi `q`.

// GET /api/quick-search?q=
export const search = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const { q } = req.validated?.query as QuickSearchQuery;
  sendJson(
    res,
    await quickSearchService.quickSearch({ userId: req.user.id, role: req.user.role }, q),
    NO_STORE,
  );
};
