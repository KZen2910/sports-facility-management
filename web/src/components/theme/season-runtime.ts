"use client";

import { useSyncExternalStore } from "react";
import {
  SEASON_CONFIG_ELEMENT_ID,
  SEASON_CSS_LINK_ID,
  SEASON_EXTRA_CSS,
  SEASON_EXTRA_CSS_LINK_PREFIX,
  SEASON_PREVIEW_KEY,
  seasonCssHref,
  seasonExtraCssHref,
  safeJson,
} from "@/lib/season-keys";
import {
  SCOPE_ATTR,
  SEASON_CATALOG_WEB,
  parseSeasonConfig,
  resolveSeason,
  sanitizeSeasons,
  seasonArea,
  type SeasonArea,
  type SeasonConfig,
  type SeasonId,
  type SeasonScope,
  type SeasonScopeAttr,
} from "@/lib/seasonal-theme";
import { tetZodiacKey } from "@/lib/tet-calendar";

// Phần chạy ở trình duyệt của chủ đề theo mùa (design 4.2): áp lại thuộc tính trên <html> khi Quản lý
// xem trước hoặc vừa lưu, không cần tải lại trang. Cùng quy tắc với SEASON_INIT_SCRIPT (lib/season-init.ts).

type Preview = { id: SeasonId; scope: SeasonScope };

/** Cấu hình do server nhúng vào `#sfc-seasons` (hỏng / thiếu thì mặc định). */
export function readEmbeddedSeasons(): SeasonConfig[] {
  try {
    const element = document.getElementById(SEASON_CONFIG_ELEMENT_ID);
    return sanitizeSeasons(JSON.parse(element?.textContent ?? "null"));
  } catch {
    return sanitizeSeasons(null);
  }
}

/** Xem trước đang bật trong tab này (sessionStorage), hoặc null. */
export function readPreview(): Preview | null {
  try {
    const raw = sessionStorage.getItem(SEASON_PREVIEW_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { id?: unknown; scope?: unknown };
    const known = SEASON_CATALOG_WEB.some((entry) => entry.id === value.id);
    const scope = value.scope;
    if (known && (scope === "TOGGLE" || scope === "SITE" || scope === "SITE_FX")) {
      return { id: value.id as SeasonId, scope };
    }
  } catch {
    // sessionStorage bị chặn / JSON hỏng: coi như không xem trước
  }
  return null;
}

function ensureCss(id: SeasonId, scope: SeasonScope) {
  if (scope === "TOGGLE") return;
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
  ensureMainCss(id, seasonCssHref(id, buildId));
  ensureExtraCss(id, buildId);
}

function ensureMainCss(id: SeasonId, href: string) {
  const existing = document.getElementById(SEASON_CSS_LINK_ID);
  if (existing) {
    // Đổi chủ đề khi đã có <link> của chủ đề khác (xem trước Tết trong mùa Noel): trỏ sang file của chủ
    // đề mới, nếu không tet.css không bao giờ được tải
    if (!existing.getAttribute("href")?.startsWith(`/themes/${id}.css`)) {
      existing.setAttribute("href", href);
    }
    return;
  }
  const link = document.createElement("link");
  link.id = SEASON_CSS_LINK_ID;
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute("blocking", "render");
  document.head.appendChild(link);
}

/** CSS phụ của chủ đề (ADR-0038): thêm cái còn thiếu, gỡ cái của chủ đề khác (giữ DOM sạch). */
function ensureExtraCss(id: SeasonId, buildId: string) {
  const wanted = new Set<string>(Object.hasOwn(SEASON_EXTRA_CSS, id) ? SEASON_EXTRA_CSS[id] : []);
  for (const link of document.querySelectorAll(`link[id^="${SEASON_EXTRA_CSS_LINK_PREFIX}"]`)) {
    if (!wanted.has(link.id.slice(SEASON_EXTRA_CSS_LINK_PREFIX.length))) link.remove();
  }
  for (const name of wanted) {
    const linkId = `${SEASON_EXTRA_CSS_LINK_PREFIX}${name}`;
    if (document.getElementById(linkId)) continue;
    const link = document.createElement("link");
    link.id = linkId;
    link.rel = "stylesheet";
    link.href = seasonExtraCssHref(name, buildId);
    link.setAttribute("blocking", "render");
    document.head.appendChild(link);
  }
}

/** Lớp con giáp của Tết (`data-season-zodiac`): gắn theo năm Tết đang / sắp tới nếu có bộ hình, ngược lại gỡ. */
function setZodiac(root: HTMLElement, id: SeasonId, now: Date) {
  // TODO(PR2): "tet" gắn cứng; khi có chủ đề âm lịch thứ hai, đưa việc chọn bộ hình vào danh mục
  const zodiac = id === "tet" ? tetZodiacKey(now) : undefined;
  if (zodiac) root.setAttribute("data-season-zodiac", zodiac);
  else root.removeAttribute("data-season-zodiac");
}

/** Tính lại chủ đề đang hiện (xem trước thắng cấu hình) rồi gắn / gỡ thuộc tính trên <html>. */
export function applySeason(
  seasons: readonly SeasonConfig[] = readEmbeddedSeasons(),
  now: Date = new Date(),
) {
  const root = document.documentElement;
  const preview = readPreview();
  const active = preview ?? resolveSeason(now, seasons);
  if (active) {
    root.setAttribute("data-season", active.id);
    root.setAttribute("data-season-scope", SCOPE_ATTR[active.scope]);
    setZodiac(root, active.id, now);
    ensureCss(active.id, active.scope);
  } else {
    root.removeAttribute("data-season");
    root.removeAttribute("data-season-scope");
    root.removeAttribute("data-season-zodiac");
  }
  // Mốc E2E của chunk GSAP chỉ có nghĩa khi Tết + SITE_FX: đổi mức / tắt chủ đề trong lúc tab mở thì gỡ
  if (!active || active.id !== "tet" || active.scope !== "SITE_FX") {
    root.removeAttribute("data-tet-fx");
  }
  if (preview) root.setAttribute("data-season-preview", "");
  else root.removeAttribute("data-season-preview");
  root.setAttribute("data-season-area", seasonArea(location.pathname));
}

/** Bật xem trước theo mức đang chọn trên form (không gọi API, chỉ trong tab này – BR-05). */
export function startPreview(id: SeasonId, scope: SeasonScope) {
  try {
    sessionStorage.setItem(SEASON_PREVIEW_KEY, JSON.stringify({ id, scope }));
  } catch {
    // Không lưu được: vẫn áp cho trang đang mở
  }
  applySeason();
  if (!readPreview()) {
    const root = document.documentElement;
    root.setAttribute("data-season", id);
    root.setAttribute("data-season-scope", SCOPE_ATTR[scope]);
    root.setAttribute("data-season-preview", "");
    setZodiac(root, id, new Date());
    ensureCss(id, scope);
  }
}

/** Tắt xem trước: trở về theo cấu hình thật, không tải lại trang. */
export function stopPreview() {
  try {
    sessionStorage.removeItem(SEASON_PREVIEW_KEY);
  } catch {
    // bỏ qua
  }
  applySeason();
}

/** Kênh báo cho các tab khác cùng trình duyệt (cùng origin) khi Quản lý vừa lưu một chủ đề. */
export const SEASON_SYNC_CHANNEL = "sfc-season-sync";

/** Áp cấu hình đã lưu vào JSON nhúng rồi tính lại thuộc tính / CSS / phần trang trí cho tab này. */
function applyConfigLocally(saved: SeasonConfig) {
  const seasons = readEmbeddedSeasons().filter((config) => config.id !== saved.id);
  seasons.push(saved);
  const element = document.getElementById(SEASON_CONFIG_ELEMENT_ID);
  if (element) element.textContent = safeJson(seasons);
  applySeason(seasons);
}

// MỘT kênh trong module cho cả phát lẫn nghe: BroadcastChannel không gửi lại tin cho chính đối tượng
// đã phát, nên tab không tự nhận lại tin của mình.
let channel: BroadcastChannel | null = null;
const savedListeners = new Set<(config: SeasonConfig) => void>();

function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof BroadcastChannel !== "function") return null;
  try {
    channel = new BroadcastChannel(SEASON_SYNC_CHANNEL);
  } catch {
    channel = null;
  }
  return channel;
}

/**
 * Quản lý vừa lưu: cập nhật JSON nhúng và áp ngay cho tab này (TQ-5), rồi báo các tab khác của cùng trình
 * duyệt (BroadcastChannel). Tab của khách ở máy khác không realtime: tải lại là đủ (ADR-0039).
 */
export function applySavedConfig(saved: SeasonConfig) {
  // Chỉ giữ trường của cấu hình (bản từ màn hình cài đặt còn mang tên, version, defaults…)
  const config = parseSeasonConfig(saved);
  if (!config) return;
  applyConfigLocally(config);
  try {
    getChannel()?.postMessage(config);
  } catch {
    // Không phát được: các tab khác đổi sau khi tải lại
  }
}

/** Chỉ cho test: đóng và quên kênh đang giữ để ca sau tạo lại từ đầu. */
export function resetSeasonChannelForTest() {
  channel?.close();
  channel = null;
  savedListeners.clear();
}

/** Đăng ký nhận khi tab KHÁC lưu chủ đề (màn hình cài đặt dùng để làm mới dữ liệu / version). */
export function onSavedElsewhere(listener: (config: SeasonConfig) => void): () => void {
  savedListeners.add(listener);
  return () => void savedListeners.delete(listener);
}

/**
 * Nghe tab khác báo đã lưu chủ đề; trả hàm huỷ. Dữ liệu nhận được luôn kiểm lại trước khi áp. Không bao
 * giờ ném lỗi (chạy ở root layout): không tạo được kênh thì bỏ qua.
 */
export function listenSavedConfig(): () => void {
  const active = getChannel();
  if (!active) return () => {};
  active.onmessage = (event: MessageEvent<unknown>) => {
    const config = parseSeasonConfig(event.data);
    if (!config) return;
    applyConfigLocally(config);
    for (const listener of savedListeners) listener(config);
  };
  return () => {
    active.onmessage = null;
    active.close();
    if (channel === active) channel = null;
  };
}

// ---------------------------------------------------------------------------------------------

export type SeasonAttrs = {
  season: SeasonId | null;
  scope: SeasonScopeAttr | null;
  area: SeasonArea | null;
  preview: boolean;
  dark: boolean;
};

const SERVER_KEY = "|||0|0";
const WATCHED = [
  "class",
  "data-season",
  "data-season-scope",
  "data-season-area",
  "data-season-preview",
];

function snapshot(): string {
  const root = document.documentElement;
  return [
    root.getAttribute("data-season") ?? "",
    root.getAttribute("data-season-scope") ?? "",
    root.getAttribute("data-season-area") ?? "",
    root.hasAttribute("data-season-preview") ? "1" : "0",
    root.classList.contains("dark") ? "1" : "0",
  ].join("|");
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: WATCHED });
  return () => observer.disconnect();
}

function parse(key: string): SeasonAttrs {
  const [season, scope, area, preview, dark] = key.split("|");
  return {
    season: (season || null) as SeasonId | null,
    scope: (scope || null) as SeasonScopeAttr | null,
    area: (area || null) as SeasonArea | null,
    preview: preview === "1",
    dark: dark === "1",
  };
}

/**
 * Thuộc tính chủ đề trên <html> (script <head> và applySeason gắn). Server trả rỗng nên không lệch
 * hydration; trình duyệt cập nhật qua MutationObserver. "Tối" = lớp `dark` đã quy đổi (Q16).
 */
export function useSeasonAttrs(): SeasonAttrs {
  const key = useSyncExternalStore(subscribe, snapshot, () => SERVER_KEY);
  return parse(key);
}
