import type { Request, RequestHandler, Response } from "express";
import { Role } from "../../generated/prisma/enums";
import { forbidden, unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import { clientKey } from "../../middlewares/rateLimit";
import { confirmProposal, dismissProposal, proposalExpired } from "./ai.confirm.service";
import type { Proposal, ProposalStore } from "./ai.proposals";
import { aiUserKey } from "./ai.rateLimit";
import type { AskInput } from "./ai.schema";
import type { AiPrincipal, AiService } from "./ai.service";

// Controller chỉ đọc request và trả response; logic nằm trong service. Express 5 tự chuyển lỗi của
// hàm async sang errorHandler.

export type AiControllerDeps = {
  service: AiService;
  proposals: ProposalStore;
  guestKey?: (req: Request) => string;
};

// Chặn Nhân viên / Quản lý khỏi /ask (Q1): 403 FORBIDDEN, đứng TRƯỚC bộ đếm phút nên không tốn lượt
export const aiRoleGate: RequestHandler = (req, _res, next) => {
  if (req.user && req.user.role !== Role.CUSTOMER) return next(forbidden());
  next();
};

export const createAiController = ({
  service,
  proposals,
  guestKey = clientKey,
}: AiControllerDeps) => {
  // Danh tính CHỈ lấy từ phiên (cookie), không bao giờ từ body
  const principalOf = (req: Request): AiPrincipal | { kind: "staff" } => {
    if (!req.user) return { kind: "guest", key: aiUserKey(req, guestKey) };
    if (req.user.role !== Role.CUSTOMER) return { kind: "staff" };
    return { kind: "customer", userId: req.user.id, key: aiUserKey(req, guestKey) };
  };

  // Đề xuất đã tìm thấy cho request này (loadProposal → limiter theo loại → controller)
  const loaded = new WeakMap<Request, Proposal>();

  // GET /api/ai/status
  const status = async (req: Request, res: Response) => {
    sendJson(res, { data: await service.status(principalOf(req)) }, NO_STORE);
  };

  // POST /api/ai/ask
  const ask = async (req: Request, res: Response) => {
    const principal = principalOf(req);
    if (principal.kind === "staff") throw forbidden();
    const { messages } = req.body as AskInput;
    res.status(200).json(await service.ask(principal, messages));
  };

  // Tìm đề xuất của CHÍNH người trong phiên; mọi trường hợp không dùng được → cùng một 410
  const loadProposal: RequestHandler = (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    const id = (req.validated?.params as { id: string }).id;
    const proposal = proposals.find(id, req.user.id, new Date());
    if (!proposal) return next(proposalExpired());
    loaded.set(req, proposal);
    next();
  };

  // Bộ đếm theo loại: BOOK dùng chung bookingLimiter, CANCEL dùng chung customerCancelLimiter (BR-04)
  const limitByKind =
    (bookLimiter: RequestHandler, cancelLimiter: RequestHandler): RequestHandler =>
    (req, res, next) => {
      const proposal = loaded.get(req);
      if (!proposal) return next(proposalExpired());
      return (proposal.kind === "BOOK" ? bookLimiter : cancelLimiter)(req, res, next);
    };

  // POST /api/ai/proposals/:id/confirm
  const confirm = async (req: Request, res: Response) => {
    const proposal = loaded.get(req);
    if (!req.user) throw unauthorized();
    if (!proposal) throw proposalExpired();
    const result = await confirmProposal(proposals, proposal, req.user.id);
    res.status(200).json({ data: result });
  };

  // POST /api/ai/proposals/:id/dismiss
  const dismiss = (req: Request, res: Response) => {
    if (!req.user) throw unauthorized();
    const id = (req.validated?.params as { id: string }).id;
    dismissProposal(proposals, id, req.user.id);
    res.status(204).end();
  };

  return { status, ask, loadProposal, limitByKind, confirm, dismiss };
};
