import type { Request, Response } from "express";
import { PUBLIC_CACHE, sendJson } from "../../lib/http";
import type {
  ThemeIdParam,
  UpdateLunarThemeInput,
  UpdateSeasonalThemeInput,
} from "./seasonal-themes.schema";
import * as service from "./seasonal-themes.service";

// Controller chỉ đọc request đã qua validate và trả response; logic nằm trong service.

export const listPublic = async (_req: Request, res: Response) => {
  sendJson(res, { data: await service.listPublic() }, PUBLIC_CACHE);
};

export const listAdmin = async (_req: Request, res: Response) => {
  res.json({ data: await service.listAdmin() });
};

export const update = async (req: Request, res: Response) => {
  const { themeId } = req.validated?.params as ThemeIdParam;
  const userId = req.user?.id as number;
  res.json({
    data: await service.updateTheme(
      themeId,
      req.body as UpdateSeasonalThemeInput | UpdateLunarThemeInput,
      userId,
    ),
  });
};
