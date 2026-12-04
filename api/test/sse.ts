import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { app } from "../src/app";

// Parser SSE nhỏ cho test luồng /api/chat/stream (live-chat): dựng app.listen(0), đọc luồng bằng
// fetch, gom sự kiện và dòng comment (": ping"). Không phụ thuộc thư viện ngoài.

export type SseEvent = { event: string; id: string | null; data: unknown; at: number };

export const startServer = async (): Promise<{ server: Server; url: string }> => {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}` };
};

export const stopServer = (server: Server): Promise<void> =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

export type StreamHandle = {
  status: number;
  headers: Headers;
  events: SseEvent[];
  comments: string[];
  raw: () => string;
  ended: () => boolean;
  waitFor: (pred: (e: SseEvent) => boolean, ms?: number) => Promise<SseEvent>;
  waitEnd: (ms?: number) => Promise<void>;
  // Chờ một lúc rồi kiểm không có sự kiện thoả pred (ca "không nhận")
  expectNone: (pred: (e: SseEvent) => boolean, ms?: number) => Promise<void>;
  close: () => void;
  json: () => Promise<unknown>;
};

const parseBlock = (block: string, events: SseEvent[], comments: string[]) => {
  let event = "message";
  let id: string | null = null;
  const data: string[] = [];
  let any = false;
  for (const line of block.split("\n")) {
    if (line.startsWith(":")) {
      comments.push(line);
      continue;
    }
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("id:")) id = line.slice(3).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
    else if (line.startsWith("retry:")) {
      event = "retry";
      data.push(line.slice(6).trim());
    } else continue;
    any = true;
  }
  if (!any) return;
  const text = data.join("\n");
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // retry: số
  }
  events.push({ event, id, data: parsed, at: Date.now() });
};

export const openStream = (
  url: string,
  cookie?: string,
  headers: Record<string, string> = {},
  query = "",
): Promise<StreamHandle> => openStreamAt(url, "/api/chat/stream", cookie, headers, query);

// Mở một luồng SSE ở đường dẫn tuỳ ý (luồng công khai của lưới giờ: realtime-slots)
export const openStreamAt = async (
  url: string,
  path: string,
  cookie?: string,
  headers: Record<string, string> = {},
  query = "",
  method = "GET",
): Promise<StreamHandle> => {
  const controller = new AbortController();
  const res = await fetch(`${url}${path}${query}`, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers },
    signal: controller.signal,
  });
  const events: SseEvent[] = [];
  const comments: string[] = [];
  let raw = "";
  let ended = false;
  const isStream = (res.headers.get("content-type") ?? "").includes("text/event-stream");

  if (isStream && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          raw += chunk;
          buffer += chunk;
          let idx: number;
          while ((idx = buffer.indexOf("\n\n")) >= 0) {
            parseBlock(buffer.slice(0, idx), events, comments);
            buffer = buffer.slice(idx + 2);
          }
        }
      } catch {
        // abort
      } finally {
        ended = true;
      }
    })();
  } else {
    ended = true;
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (pred: (e: SseEvent) => boolean, ms = 3000) => {
    const start = Date.now();
    for (;;) {
      const found = events.find(pred);
      if (found) return found;
      if (Date.now() - start > ms) {
        throw new Error(
          `SSE: hết ${ms}ms chờ sự kiện; đã nhận ${JSON.stringify(events.map((e) => e.event))}`,
        );
      }
      await sleep(10);
    }
  };

  return {
    status: res.status,
    headers: res.headers,
    events,
    comments,
    raw: () => raw,
    ended: () => ended,
    waitFor,
    waitEnd: async (ms = 3000) => {
      const start = Date.now();
      while (!ended) {
        if (Date.now() - start > ms) throw new Error("SSE: luồng chưa đóng");
        await sleep(10);
      }
    },
    expectNone: async (pred, ms = 300) => {
      await sleep(ms);
      expectNoMatch(events.filter(pred));
    },
    close: () => controller.abort(),
    json: () => res.json(),
  };
};

const expectNoMatch = (found: SseEvent[]) => {
  if (found.length > 0)
    throw new Error(`SSE: nhận sự kiện không mong đợi ${JSON.stringify(found)}`);
};
