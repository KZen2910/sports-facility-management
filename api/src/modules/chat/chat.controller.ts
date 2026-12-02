import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import * as inbox from "./chat.inbox.service";
import type {
  ChatIdParam,
  CreateConversationInput,
  CustomerHistoryQuery,
  InboxQuery,
  MessagesQuery,
  ReadInput,
  SendMessageInput,
  StartQuery,
} from "./chat.schema";
import type { ChatActor } from "./chat.scope";
import * as customer from "./chat.customer.service";
import * as writes from "./chat.send.service";
import * as service from "./chat.service";

// Controller chỉ đọc request và trả response; quyền / phạm vi kiểm trong service (ADR-0011).
// Mọi response no-store: có tin nhắn và SĐT khách.

export const actorOf = (req: Request): ChatActor => {
  if (!req.user) throw unauthorized();
  return { userId: req.user.id, role: req.user.role };
};

const idOf = (req: Request) => (req.validated?.params as ChatIdParam).id;

export const start = async (req: Request, res: Response) => {
  const { venueSlug } = req.validated?.query as StartQuery;
  sendJson(res, await customer.getStart(actorOf(req), venueSlug), NO_STORE);
};

export const create = async (req: Request, res: Response) => {
  const data = await customer.createConversation(actorOf(req), req.body as CreateConversationInput);
  res.status(201);
  sendJson(res, { data }, NO_STORE);
};

export const history = async (req: Request, res: Response) => {
  const { cursor } = req.validated?.query as CustomerHistoryQuery;
  sendJson(res, await customer.listHistory(actorOf(req), cursor), NO_STORE);
};

export const detail = async (req: Request, res: Response) => {
  sendJson(res, await service.getConversation(actorOf(req), idOf(req)), NO_STORE);
};

export const messages = async (req: Request, res: Response) => {
  const query = req.validated?.query as MessagesQuery;
  sendJson(res, await service.listMessages(actorOf(req), idOf(req), query), NO_STORE);
};

// 201 tin mới; 200 khi gửi lại cùng clientMsgId (trả tin đã lưu)
export const send = async (req: Request, res: Response) => {
  const { data, created } = await writes.sendMessage(
    actorOf(req),
    idOf(req),
    req.body as SendMessageInput,
  );
  res.status(created ? 201 : 200);
  sendJson(res, { data }, NO_STORE);
};

export const read = async (req: Request, res: Response) => {
  await writes.markRead(actorOf(req), idOf(req), (req.body as ReadInput).upToId);
  res.status(204).end();
};

export const typing = async (req: Request, res: Response) => {
  await writes.sendTyping(actorOf(req), idOf(req));
  res.status(204).end();
};

export const close = async (req: Request, res: Response) => {
  sendJson(res, await service.closeConversation(actorOf(req), idOf(req)), NO_STORE);
};

export const unread = async (req: Request, res: Response) => {
  sendJson(res, await customer.getCustomerUnread(actorOf(req)), NO_STORE);
};

export const inboxList = async (req: Request, res: Response) => {
  sendJson(res, await inbox.listInbox(actorOf(req), req.validated?.query as InboxQuery), NO_STORE);
};

export const inboxUnread = async (req: Request, res: Response) => {
  sendJson(res, await inbox.getInboxUnread(actorOf(req)), NO_STORE);
};
