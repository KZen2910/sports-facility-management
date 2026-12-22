# Thiết kế: Widget chat và linh vật Rái Cá

- **Slug:** `chat-widget`
- **Trạng thái:** Đã duyệt (2026-11-29)
- **Cập nhật 2026-12-23:** Rái Cá 3D (tầng 2, mục 4.4, 4.5 và các mục 3D) đã **gỡ khỏi code**; chỉ còn tầng 0 và tầng 1 (2.5D SVG). Không còn `render-mode.ts`, `otter/three/`, `load3D`, cờ `NEXT_PUBLIC_MASCOT_3D`. Phần 3D trong tài liệu này là lịch sử thiết kế, xem [ADR-0016](../../adr/0016-widget-chat-tai-theo-tang-linh-vat-va-nguon-tra-loi-thay-duoc.md).
- **Cập nhật 2026-11-30 theo code:** history.ts kiểm tay (bỏ Zod), đổi skin qua `active-skin.ts` + `active-badge.ts`, panel-shell tầng 0 + Radix Dialog tầng 1, `--sfc-bottom-bar`, `ChatSpacer`, màu linh vật, số đo chunk / Lighthouse, ngân sách tầng 1 (chủ dự án chấp nhận 2026-11-30, mục 4.4)
- **Yêu cầu:** [requirements.md](requirements.md)
- **Google Doc:** không dùng
- **Giao diện:** [ui-design.md](ui-design.md) (sau bước Figma)
- **ADR:** [ADR-0016](../../adr/0016-widget-chat-tai-theo-tang-linh-vat-va-nguon-tra-loi-thay-duoc.md)

## 1. Tóm tắt giải pháp

Widget chỉ chạy ở trình duyệt, **không có API mới, không đổi database** (đã kiểm lại: BR-07 cấm gọi API, BR-09 lưu lịch sử trong `sessionStorage`). Mã chia **3 tầng tải**: tầng 0 là nút nổi (vài KB, có trong JS ban đầu), tầng 1 là khung chat + bot soạn sẵn + Rái Cá 2.5D (tải ở lần bấm đầu), tầng 2 là Rái Cá 3D (Three.js + React Three Fiber, chỉ tải khi khung đã mở **và** máy đủ điều kiện). Ba thứ tách nhau qua hai interface: `MascotSkin` (linh vật nhận cùng 7 trạng thái, 2.5D và 3D dùng chung tham số mặt) và `AnswerSource` (nguồn trả lời; bước này là kịch bản soạn sẵn, sau thay / ghép live chat bước 17, AI bước 24).

## 2. API

Không có endpoint mới, không sửa endpoint cũ. Dữ liệu duy nhất widget đọc là người đang đăng nhập qua `useMe()` (`GET /api/auth/me`, đã có, cache TanStack Query `["me"]` dùng chung với header) để chọn menu theo vai trò và lời chào theo tên. Collection Postman không đổi.

### Luồng mở widget (thay cho sơ đồ API)

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant L as ChatLauncher (tầng 0)
    participant P as ChatPanel (tầng 1, chunk lazy)
    participant M as MascotStage
    participant T as Otter3D (tầng 2, chunk three + R3F)
    U->>L: rê chuột / focus / chạm nút nổi
    L-->>P: import() sớm (prefetch chunk tầng 1)
    U->>L: bấm / Enter
    L->>P: open = true (state trong bộ nhớ)
    alt chunk tầng 1 lỗi mạng
        P-->>U: "Không mở được khung chat" + nút Thử lại
    else tải xong
        P->>P: đọc sessionStorage (lỗi → lịch sử rỗng), chờ useMe hết pending
        P->>M: hiện Rái Cá 2.5D ngay + lời chào, menu theo vai trò
        M->>M: chooseRenderMode(WebGL, reduced-motion, CPU, RAM, saveData)
        alt "2d"
            M-->>U: giữ 2.5D
        else "3d"
            M->>T: import() chunk 3D
            alt tải lỗi / context WebGL mất / < 30 FPS
                T-->>M: báo lỗi → giữ 2.5D, nhớ "2d" trong tab
            else khung hình đầu đã vẽ
                T-->>M: onReady → đổi 2.5D sang 3D (mờ chéo 150ms, cùng khung kích thước)
            end
        end
    end
    U->>P: Esc / nút đóng
    P->>L: open = false, focus về nút nổi; huỷ Canvas (dừng vòng vẽ)
```

## 3. Database

Không thay đổi. Không có migration, không vẽ ERD (không bảng nào bị tạo / sửa).

## 4. Frontend

### 4.1 Màn hình

| Màn hình | Đường dẫn | Server / Client | API dùng | Ghi chú (SEO, 4 trạng thái) | Figma |
| --- | --- | --- | --- | --- | --- |
| Nút nổi Rái Cá (đóng) | mọi trang trừ `/staff/scan`, `/offline` | Client, có SSR (HTML có sẵn nút) | không | Không phải màn hình lấy dữ liệu. Không thêm `h1`, không đổi metadata / JSON-LD | Có (chủ dự án chọn vẽ, ngoài 5 màn hình chính) |
| Khung chat mở – máy tính (≥ 640px) | như trên | Client, `ssr: false` | `useMe` (đã có) | Đang tải: khung + 2 bong bóng skeleton (chunk tầng 1 đang tải hoặc `useMe` pending). Lỗi: "Không mở được khung chat. Kiểm tra kết nối rồi thử lại" + nút Thử lại (gọi lại `import()`). Rỗng: không có – lịch sử rỗng thì hiện lời chào + menu. Có dữ liệu: danh sách tin | Có |
| Khung chat mở – điện thoại (< 640px, toàn màn hình) | như trên | như trên | như trên | như trên | Có |
| Concept linh vật (2–3 phương án) + bảng 7 biểu cảm | – | – | – | Đầu vào cho cả bản 3D dựng trong code và bản 2.5D SVG | Có |

### 4.2 Vị trí file

Theo quy ước `web/src/features/<tên>/` đang dùng (booking, check-in…):

```
web/src/lib/text.ts                         foldVietnamese() dùng chung (slugify.ts gọi lại hàm này)
web/src/features/chat-widget/
  config.ts                                 hằng số: HIDDEN_PATHS, kích thước, thời gian, giới hạn
  links.ts                                  ALLOWED_HREFS (union literal) + isAllowedHref()
  visibility.ts                             isChatVisible(pathname), fabBottomOffset(...) – hàm thuần
  history.ts                                đọc / ghi sessionStorage (kiểm dạng bằng tay, try/catch), cắt 50 tin
  conversation.ts                           reducer hội thoại (ready / thinking / typing)
  use-chat.ts                               hook nối reducer + AnswerSource + history + hẹn giờ
  answers/types.ts                          AnswerSource, BotReply, MenuItem, Audience
  answers/script.ts                         FILE DỮ LIỆU kịch bản (BR-06) – sửa nội dung chỉ ở đây
  answers/match.ts                          so khớp từ khoá
  answers/scripted-source.ts                AnswerSource soạn sẵn
  mascot/types.ts                           MascotState, FaceParams, MascotProps, MascotSkin
  mascot/expression.ts                      bảng tham số mặt cho 7 trạng thái + damp() + mouthForChar()
  mascot/mascot-machine.ts                  máy trạng thái linh vật (thuần, có thời hạn)
  mascot/render-mode.ts                     chooseRenderMode(env) + FPS guard (thuần)
  mascot/use-mascot.ts                      hook: machine + hẹn giờ + gaze + talkRef
  mascot/mascot-stage.tsx                   chọn 2.5D / 3D, Suspense + ErrorBoundary → 2.5D
  mascot/active-skin.ts                     skin đang dùng (tầng 1)
  mascot/active-badge.ts                    huy hiệu tĩnh của skin đang dùng (tầng 0 chỉ nạp file này)
  mascot/otter/index.ts                     otterSkin: MascotSkin
  mascot/otter/palette.ts                   màu lông, bụng, mũi, bóng (sáng / tối)
  mascot/otter/otter-badge.tsx              SVG tĩnh đầu Rái Cá cho nút nổi (tầng 0)
  mascot/otter/otter-flat.tsx               bản 2.5D SVG (tầng 1)
  mascot/otter/three/otter-3d.tsx           Canvas R3F (tầng 2) – CHỈ thư mục three/ được import three
  mascot/otter/three/otter-model.tsx        dựng thân, đầu, tai, tay, đuôi, bóng từ khối hình học
  mascot/otter/three/rig.ts                 tư thế theo trạng thái + thời gian (thuần, test được)
  components/chat-widget.tsx                gốc: mount trong layout, giữ open, dynamic import panel
  components/chat-launcher.tsx              nút nổi (tầng 0)
  components/chat-spacer.tsx                khối đệm trong luồng để cuối trang không bị nút che
  components/panel-shell.tsx                khung chờ không Radix (đang tải / lỗi tải) – tầng 0
  components/chat-panel.tsx                 khung chat (tầng 1)
  components/chat-header.tsx                linh vật + "Rái Cá" + Bắt đầu lại + Đóng (+ slot bước 19)
  components/message-list.tsx, message-bubble.tsx, typing-text.tsx
  components/quick-replies.tsx, answer-links.tsx, chat-input.tsx
  components/live-announcer.tsx             vùng aria-live đọc tin khi hiện đủ
  use-bottom-obstruction.ts                 thanh đáy đang hiện báo chiều cao cho nút nổi (CSS var)
```

### 4.3 Cây component và nơi mount

`web/src/app/layout.tsx`, trong `QueryProvider`, ngay sau `<BottomNav />`, trước `<LazyToaster />`:

```
RootLayout
└─ QueryProvider
   ├─ SiteHeader / main / SiteFooter / BottomNav (giữ nguyên)
   └─ ChatWidget                       "use client" – tầng 0
      ├─ ChatSpacer                    div aria-hidden h-[72px], trong suốt (sau chân trang còn đệm của BottomNav)
      ├─ ChatLauncher                  button 56×56, huy hiệu từ active-badge.ts, aria-expanded, aria-controls
      ├─ PanelShell                    khung chờ không Radix: đang tải / lỗi tải + Thử lại
      └─ ChatPanel (next/dynamic, ssr:false, chỉ render sau lần mở đầu)   – tầng 1
         └─ Dialog (radix-ui sẵn có, chỉ ở tầng 1); Overlay chỉ khi modal (< 640px)
            ├─ ChatHeader → MascotStage → OtterFlat | lazy(Otter3D)      – tầng 2
            ├─ MessageList → MessageBubble (TypingText) + AnswerLinks
            ├─ QuickReplies (menu theo vai trò)
            ├─ ChatInput (label ẩn, maxLength 200)
            └─ LiveAnnouncer (sr-only, aria-live="polite")
```

- Root layout không remount khi chuyển trang phía client, nên trạng thái mở / đóng và hội thoại tự giữ qua các trang (AC-01.4). Lịch sử còn được ghi `sessionStorage` để sống qua tải lại; **trạng thái mở không lưu** (tải lại trang thì khung đóng – tránh tự tải chunk 3D lúc tải trang, xem QT-2).
- `ChatWidget` trả `null` khi `!isChatVisible(pathname)` (`usePathname` có giá trị ngay khi SSR, như `HideInAdmin`), nên HTML server và client khớp nhau.

### 4.4 Lazy-load và ngân sách kích thước

| Tầng | Nội dung | Khi nào tải | Ngân sách (gzip) | Ước lượng |
| --- | --- | --- | --- | --- |
| 0 | `ChatWidget`, `ChatLauncher`, `ChatSpacer`, `PanelShell`, huy hiệu, `visibility.ts` | JS ban đầu mọi trang | ≤ 4 KB | **đo: +2,8 KB** |
| 1 | `ChatPanel` + kịch bản + so khớp + history + máy trạng thái + `OtterFlat` | `import()` khi rê chuột / focus / `pointerdown` vào nút (prefetch), chắc chắn khi bấm | ≤ 25 KB (xem đề xuất dưới) | **đo: 17,3 KB riêng; 39,1 KB tính cả Radix Dialog + icon dùng chung** |
| 2 | `three` + `@react-three/fiber` (+ react-reconciler, zustand) + `otter-3d` | Sau khi khung mở và `chooseRenderMode() === "3d"` | ≤ 260 KB | **đo: 244,5 KB** (ước lượng ban đầu ~230 KB) |

**Chủ dự án chấp nhận 2026-11-30:** định nghĩa lại ngân sách tầng 1 là "phần riêng ≤ 25 KB; phần dùng chung (Radix Dialog, icon) được cache và dùng lại với các trang khác". Theo định nghĩa này tầng 1 đạt (17,3 KB); theo định nghĩa cũ (tính cả chunk dùng chung) thì vượt (39,1 KB).

**Lighthouse Mobile đo local (2026-11-30):** `/` 91, `/venues/nha-thi-dau-binh-minh` 95 – đều ≥ 90. Chi tiết trong `docs/lighthouse.md`.

Cách giữ đúng:
- Tầng 1: `const ChatPanel = dynamic(() => import("./chat-panel"), { ssr: false, loading: PanelSkeleton })`, chỉ render khi `hasOpened`; hàm `preloadPanel = () => import("./chat-panel")` gọi ở `onPointerEnter` / `onFocus` / `onPointerDown`.
- Tầng 2: `mascot-stage.tsx` dùng `lazy(() => otterSkin.load3D())`, `load3D = () => import("./three/otter-3d")`. Không file nào ngoài `mascot/otter/three/` được import `three` hay `@react-three/*`: chặn bằng ESLint `no-restricted-imports` (override cho thư mục `three/`) **và** một test đọc mã nguồn (giống `app/motion.test.ts`).
- **Không dùng `@react-three/drei`**: các khối cần (Sphere, Capsule, Torus, Cylinder, Lathe) có sẵn trong three; `Environment` của drei tải file HDR từ CDN ngoài; bóng đổ làm bằng một mặt phẳng `CanvasTexture` gradient. Bớt ~30–60 KB và một yêu cầu mạng ra ngoài.
- Service worker (`public/sw.js`) đã cache-first `/_next/static/*`, nên chunk 3D chỉ tải một lần mỗi bản build; không cần sửa `sw.js`.
- Lighthouse không bấm nút, nên chỉ tầng 0 ảnh hưởng điểm. Nút nổi `position: fixed`, kích thước cố định, có trong HTML server → CLS 0. Dịch chuyển do thanh đáy / thanh xác nhận dùng `transform: translateY` (thay đổi transform không tính là layout shift). Nút không có animation lúc tải trang.
- Đo: `next build`, tìm chunk chứa `WebGLRenderer` và chunk chứa `chat-panel`, đo bằng `gzip -c <file> | wc -c`; ghi vào `docs/lighthouse.md` cùng Lighthouse Mobile `/` và `/venues/nha-thi-dau-binh-minh` (trung vị 3 lần, cách đo như các lần trước). Mục tiêu: không giảm quá 2 điểm so với bảng 2026-11-28 và đều ≥ 90.

### 4.5 Lớp linh vật

```ts
// mascot/types.ts
export const MASCOT_STATES = ["idle", "thinking", "talking", "happy", "sorry", "wave", "point"] as const;
export type MascotState = (typeof MASCOT_STATES)[number];

/** Tham số mặt + thân, chuẩn hoá, dùng chung cho 2.5D và 3D. */
export type FaceParams = {
  eyeOpen: number;    // 0 nhắm … 1 mở (chớp mắt kéo về 0 trong 120ms)
  browRaise: number;  // -1 cau … 1 nhướng
  browTilt: number;   // -1 buồn (trong cao) … 1 tức (trong thấp)
  mouthOpen: number;  // 0 … 1
  mouthCurve: number; // -1 mếu … 1 cười
  earDroop: number;   // 0 dựng … 1 cụp
  sweat: number;      // 0 … 1 (giọt mồ hôi)
  blush: number;      // 0 … 1
  headTilt: number;   // radian, -0.3 … 0.3
};

export type Gaze = { x: number; y: number }; // -1 … 1, null = nhìn thẳng

export type MascotProps = {
  state: MascotState;
  /** Đọc trong vòng vẽ, không gây render lại: mouthOpen khi đang trả lời, gaze theo chuột. */
  liveRef: React.RefObject<{ talk: number; gaze: Gaze | null }>;
  reducedMotion: boolean;
  theme: "light" | "dark";
  onReady?: () => void;       // 3D: đã vẽ khung hình đầu
  onFailure?: (reason: "load" | "context-lost" | "slow") => void;
};

export type MascotSkin = {
  id: string;                  // "otter"
  displayName: string;         // "Rái Cá"
  expressions: Record<MascotState, FaceParams>;
  Badge: React.ComponentType;  // icon nút nổi (tầng 0)
  Flat: React.ComponentType<MascotProps>;                                     // 2.5D
  load3D?: () => Promise<{ default: React.ComponentType<MascotProps> }>;      // không có → chỉ 2.5D
};
```

Đổi linh vật sau này = thêm một `MascotSkin` khác rồi sửa `mascot/active-skin.ts` (skin, tầng 1) và `mascot/active-badge.ts` (huy hiệu, tầng 0 – tách riêng để tầng 0 chỉ nạp huy hiệu tĩnh, không kéo cả skin); chat không biết linh vật là gì (BR-15c, chưa cho người dùng chọn).

**Biểu cảm theo trạng thái** (`expression.ts`, giá trị đích; ui-designer có thể chỉnh số theo Figma):

| Trạng thái | eyeOpen | brow (raise / tilt) | mouth (open / curve) | earDroop | sweat | headTilt | Ngôn ngữ cơ thể |
| --- | --- | --- | --- | --- | --- | --- | --- |
| idle | 1 (chớp ngẫu nhiên 2.5–5s) | 0 / 0 | 0 / 0.4 | 0 | 0 | 0 | nhún thở 0.25 Hz; rảnh > 8s thì tung bóng một lần |
| thinking | 0.8, mắt liếc lên | 0.4 / 0 | 0 / 0 | 0.1 | 0 | 0.2 | nghiêng đầu, tay gãi cằm, bóng đứng yên |
| talking | 1 | 0.2 / 0 | `talk` theo chữ / 0.3 | 0 | 0 | 0 | gật nhẹ theo câu |
| happy | 0.6 (mắt cười) | 0.5 / 0 | 0.4 / 1 | 0 | 0 | 0 | đuôi vẫy, nảy người 1 lần |
| sorry | 0.9 | 0.3 / -0.8 | 0.1 / -0.5 | 1 | 1 | -0.15 | tai cụp, giọt mồ hôi, ôm bóng sát người |
| wave | 1 | 0.5 / 0 | 0.3 / 0.9 | 0 | 0 | 0.1 | tay phải vẫy 2 nhịp, tay trái ôm bóng |
| point | 1, mắt nhìn xuống nút liên kết | 0.3 / 0 | 0.1 / 0.6 | 0 | 0 | 0 | tay chỉ xuống phía nút liên kết |

**Chuyển mượt:** mỗi khung hình mọi tham số đi về giá trị đích bằng `damp(current, target, lambda, dt) = target + (current - target) * Math.exp(-lambda * dt)` (lambda 10 cho mặt, 6 cho thân); dt chặn ≤ 0.1s để tab quay lại không giật. 2.5D và 3D gọi cùng hàm này. Khi `reducedMotion`: gán thẳng giá trị đích, không nhún, không tung bóng, không vẫy đuôi; vẫn đổi biểu cảm.

**Miệng khi trả lời:** `TypingText` mỗi ký tự mới ghi `liveRef.current.talk = mouthForChar(ch)` (nguyên âm a/ă/â/o/ô/ơ → 0.8, e/ê/i/u/ư/y → 0.5, phụ âm → 0.25, khoảng trắng / dấu câu → 0); vòng vẽ `damp` về giá trị đó nên miệng mấp máy không cần React render lại.

**Mắt nhìn theo chuột:** chỉ khi khung mở và `matchMedia("(hover: hover) and (pointer: fine)")`; một listener `pointermove` (passive) trên `window`, gom theo `requestAnimationFrame`, tính vector từ tâm linh vật, chia cho 400px, chặn trong hình tròn bán kính 1 → `liveRef.current.gaze`. Thiết bị cảm ứng: `gaze = null`. Gỡ listener khi đóng.

**Máy trạng thái linh vật** (`mascot-machine.ts`, hàm thuần `next(state, event) → { state, holdMs | null }`; hook đặt `setTimeout` theo `holdMs`, hết hạn gửi `TIMEOUT`):

```mermaid
stateDiagram-v2
    [*] --> wave: OPEN (lịch sử rỗng)
    [*] --> idle: OPEN (đã có lịch sử)
    wave --> idle: TIMEOUT 1600ms
    idle --> thinking: ASK
    happy --> thinking: ASK
    sorry --> thinking: ASK
    point --> thinking: ASK
    thinking --> talking: REPLY_START (sau 400–800ms)
    talking --> point: REPLY_DONE, có nút liên kết
    talking --> happy: REPLY_DONE, câu trả lời thường
    talking --> sorry: REPLY_DONE, "chưa hiểu" / "sắp có"
    point --> happy: TIMEOUT 1200ms
    happy --> idle: TIMEOUT 1500ms
    sorry --> idle: TIMEOUT 2000ms
```

Sự kiện `ASK` đến giữa chừng (người dùng hỏi tiếp khi bot đang gõ) luôn thắng, đưa về `thinking`. `CLOSE` reset về `idle` và huỷ mọi hẹn giờ.

**Chọn 3D hay 2.5D** (`render-mode.ts`, nhận `env` tiêm vào để test; **chốt ngưỡng**):

| Điều kiện (kiểm theo thứ tự) | Kết quả |
| --- | --- |
| `sessionStorage["sfc-chat-render"] === "2d"` (đã hạ cấp trước đó trong tab) | 2d |
| `prefers-reduced-motion: reduce` | 2d |
| `navigator.connection?.saveData === true` | 2d |
| `navigator.hardwareConcurrency` có và `≤ 4` | 2d |
| `navigator.deviceMemory` có và `≤ 2` (GB) | 2d |
| Tạo canvas tạm, `getContext("webgl2", { failIfMajorPerformanceCaveat: true })` rồi thử `"webgl"` cùng cờ đều `null` (không có WebGL hoặc chỉ có renderer phần mềm) | 2d |
| Còn lại | 3d |

Ngưỡng CPU chọn **≤ 4** (BA gợi ý ≤ 2): máy Android giá rẻ phổ biến 8 nhân nhưng yếu, còn ≤ 4 nhân gần như chắc chắn là máy cũ; `deviceMemory` chỉ có trên Chromium nên không dựa riêng vào nó. Sau khi 3D chạy còn **FPS guard**: bỏ 500ms đầu (biên dịch shader), đo 2 giây; trung bình < 30 khung/giây → `onFailure("slow")`. Sự kiện `webglcontextlost` → `onFailure("context-lost")`. Mọi `onFailure` → về 2.5D và ghi `sfc-chat-render=2d` cho cả tab. Đổi `prefers-reduced-motion` khi đang mở → đổi chế độ ngay (lắng nghe `matchMedia`).

**3D (tầng 2):** `<Canvas>` cố định cùng kích thước khung linh vật (96×96 trên máy tính, 112×112 trên điện thoại), `gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}`, `dpr={[1, 1.75]}`, camera phối cảnh 30°. Vật liệu `MeshPhysicalMaterial` có `clearcoat` cho cảm giác đồ chơi bóng; ánh sáng `HemisphereLight` + một `DirectionalLight`, đổi cường độ theo giao diện sáng / tối. Khung đóng → unmount `Canvas` (R3F tự dispose geometry / material khai báo; `CanvasTexture` tự tạo thì dispose trong cleanup) → vòng vẽ dừng. Tab ẩn (`visibilitychange`) → `frameloop="never"`. 2.5D nằm dưới 3D trong cùng khung; khi `onReady` thì 3D hiện mờ dần 150ms và 2.5D ẩn (với reduced-motion thì không vào 3D). Viền sáng ở giao diện tối: vỏ ngược mặt (back-face hull) + đèn viền.

**2.5D (tầng 1):** SVG inline, các bộ phận là `<g>` riêng (đầu, mí mắt, con ngươi, lông mày, miệng dạng path tham số `mouthCurve` / `mouthOpen`, tai, tay, đuôi, bóng, giọt mồ hôi); tham số ghi bằng CSS custom properties trên phần tử gốc qua `ref.style.setProperty` trong một vòng `requestAnimationFrame` chỉ chạy khi khung mở (reduced-motion: không có vòng, gán một lần mỗi lần đổi trạng thái). Màu từ `palette.ts`, có biến thể tối; viền sáng bản tối bằng `drop-shadow`. Hex trong `palette.ts` lấy bằng mắt từ ảnh bảng biểu cảm Figma – **cần đối chiếu `mascot/*`, `mascot/outline-dark` với Figma khi nghiệm thu**. Toàn bộ linh vật `aria-hidden="true"` (AC-04.5).

### 4.6 Bot soạn sẵn

```ts
// answers/types.ts
export type Audience = "guest" | Role;                   // Role từ lib/roles
export type ChatLink = { label: string; href: AllowedHref };   // AllowedHref: union literal trong links.ts
export type IntentId = "how-to-book" | "recurring" | "cancel-policy" | "check-in-qr" | "hours-price"
  | "contact" | "talk-to-staff" | "staff-scan" | "staff-tasks" | "admin-pricing" | "admin-kanban";

export type Intent = {
  id: IntentId;
  label: string;                         // chữ trên nút menu
  audiences: readonly Audience[];
  keywords: readonly string[];           // viết có dấu cho dễ đọc; gấp bỏ dấu lúc nạp module
  answer: string;                        // nhiều đoạn cách bằng "\n\n"; render dạng chữ
  links?: readonly [ChatLink] | readonly [ChatLink, ChatLink];   // tối đa 2 (BR-07), kiểu ép ở compile time
  mood: "happy" | "sorry";               // sorry: "Gặp nhân viên"
  /** Câu trả lời riêng cho một vai trò (vd "Mã QR check-in" của nhân viên khác của khách). */
  variants?: Partial<Record<Audience, Pick<Intent, "answer" | "links">>>;
};

export type BotReply = {
  kind: "greeting" | "answer" | "fallback" | "soon";
  intentId: IntentId | null;
  text: string;
  links: readonly ChatLink[];
};

export type AnswerContext = { audience: Audience; userName: string | null };
export type Question = { type: "menu"; intentId: IntentId } | { type: "text"; text: string };

/** Nguồn trả lời thay được (BR-15a). */
export interface AnswerSource {
  readonly id: "scripted" | (string & {});
  menu(ctx: AnswerContext): readonly { intentId: IntentId; label: string }[];
  greet(ctx: AnswerContext): BotReply;
  reply(question: Question, ctx: AnswerContext, signal: AbortSignal): Promise<BotReply>;
}
```

- **`answers/script.ts` là file dữ liệu duy nhất** (BR-06): mảng `INTENTS` theo đúng thứ tự menu BR-05, câu chào, câu "chưa hiểu", câu "sắp có", câu "Bạn muốn hỏi thêm gì không?". Số trong câu trả lời **ghép từ hằng số đang chạy**, không gõ tay: `MIN_DURATION_MINUTES`, `MAX_DURATION_MINUTES`, `SLOT_MINUTES`, `RECURRING_MIN_WEEKS`, `RECURRING_MAX_WEEKS`, `ACTIVE_RECURRING_LIMIT` (`features/booking/constants.ts`), `MAX_DAYS_AHEAD` (`features/browse/dates.ts`); thêm `CANCEL_MIN_HOURS = 24` vào `config.ts` và test so với nội dung `/chinh-sach-huy-don`. Đổi quy tắc ở hằng số thì câu trả lời đổi theo.
- **Menu theo vai trò** (`audience = me.data?.role ?? "guest"`): khách / chưa đăng nhập: 7 mục BR-05. Nhân viên: 2 mục riêng đứng **trước**, rồi 7 mục chung. Quản lý: 2 mục riêng trước, rồi 7 mục chung (xem QT-1). Vai trò chỉ quyết định menu (BR-05); quyền thật vẫn do `proxy.ts` / `requireArea` / API.
- **Liên kết:** `links.ts` giữ `ALLOWED_HREFS = ["/venues", "/account/bookings", "/chinh-sach-huy-don", "/dieu-khoan-su-dung", "/chinh-sach-bao-mat", "/chinh-sach-bao-mat#lien-he", "/staff/scan", "/staff/tasks", "/admin/pricing", "/admin/tasks"] as const`. Kiểu `AllowedHref` ép ở compile time; `AnswerLinks` kiểm thêm `isAllowedHref` lúc chạy (bỏ link lạ). Render bằng `next/link` `prefetch={false}` (tránh prefetch `/account/bookings` bị `proxy.ts` chuyển hướng – lỗi đã gặp ở docs/lighthouse.md). Khách chưa đăng nhập bấm `/account/bookings` → `proxy.ts` đưa về `/login?next=/account/bookings` (luồng sẵn có, AC-02.4). Trên điện thoại (khung toàn màn hình) bấm liên kết thì đóng khung để thấy trang; máy tính giữ khung mở.
- **So khớp (`match.ts`)**:
  1. `foldVietnamese(s)`: `normalize("NFD")`, bỏ ký tự U+0300–U+036F, `đ/Đ → d`, chữ thường, ký tự khác `[a-z0-9]` thành khoảng trắng, gộp khoảng trắng, trim. Đặt ở `web/src/lib/text.ts`; `slugify.ts` dùng lại (test slugify hiện có giữ nguyên).
  2. Từ khoá là cụm từ (`"huỷ đơn"`, `"hằng tuần"`, `"qr"`), gấp sẵn khi nạp module. Một từ khoá khớp khi `" " + input + " "` chứa `" " + keyword + " "` (khớp nguyên từ: `"huy"` không khớp `"huyen"`).
  3. Điểm của intent = số từ khoá **khác nhau** khớp. Chỉ xét intent có `audiences` chứa vai trò hiện tại (AC-02.5). Điểm cao nhất thắng; hoà → intent đứng trước trong menu. Điểm 0 → `fallback` + menu.
  4. Bộ từ khoá phải làm đúng các ví dụ AC: `"huy don truoc may tieng"` → cancel-policy; `"đặt sân hằng tuần"` → recurring (recurring có `"hằng tuần"`, `"định kỳ"`, `"mỗi tuần"`, `"đặt sân hằng tuần"` → 2 điểm; how-to-book chỉ khớp `"đặt sân"` → 1 điểm); `"thời tiết mai thế nào"` → fallback; khách gõ `"quét QR"` → check-in-qr bản khách (có `"qr"`, `"quét"`), không phải staff-scan.
- **Ô nhập:** `<input maxLength={200}>` (chặn gõ / dán quá 200, đếm `.length`); khi đủ 200 ký tự hiện "Tối đa 200 ký tự" dưới ô (`aria-describedby`). Gửi khi `text.trim().length > 0`; nút Gửi `disabled` khi rỗng. `Enter` gửi, **bỏ qua khi `event.nativeEvent.isComposing`** (bộ gõ tiếng Việt kiểu IME). `label` sr-only "Nhập câu hỏi cho Rái Cá".
- **Chỉ chữ (BR-10):** mọi tin render `{text}` trong phần tử có `whitespace-pre-line` (giữ xuống dòng); không `dangerouslySetInnerHTML`, không Markdown. Test quét mã nguồn thư mục `chat-widget/` không có chuỗi `dangerouslySetInnerHTML`.
- **Nhịp trả lời:** `thinking` ngẫu nhiên 400–800ms (hàm `random` tiêm vào để test) → chữ hiện dần 40 ký tự/giây; bấm vào tin đang chạy hoặc gửi câu mới thì hiện hết ngay; reduced-motion thì hiện ngay. Sau mỗi câu trả lời thêm dòng "Bạn muốn hỏi thêm gì không?" và hiện lại menu (AC-02.3).
- **Hội thoại (`conversation.ts`):** state `{ messages, phase: "ready" | "thinking" | "typing", typingId }`; action `GREET`, `ASK(question)`, `REPLY_START(reply)`, `REPLY_DONE`, `REVEAL_ALL`, `RESET`. Tin lưu dạng `{ id, from: "user", text }` hoặc `{ id, from: "bot", kind, intentId }` – **bot chỉ lưu `intentId`**, chữ và link dựng lại từ `script.ts` lúc hiển thị (sửa nội dung thì lịch sử cũ hiện nội dung mới; sửa tay `sessionStorage` không chèn được link lạ).

**Lịch sử (`history.ts`):** key `sfc-chat:v1`, giá trị `{ v: 1, owner: "guest" | "u:<id>", messages: [...] }`, kiểm dạng **bằng tay** (không dùng Zod: Zod thêm ~30 KB gzip, vượt ngân sách tầng 1; `history.test.ts` phủ các trường hợp sai dạng) – sai dạng / sai phiên bản / `intentId` không còn → bỏ tin đó hoặc rỗng. Cắt còn 50 tin mới nhất khi ghi. `owner` khác người đang đăng nhập (đăng nhập / đăng xuất / đổi tài khoản trên cùng tab) → xoá. Đăng xuất: `useLogout` gọi thêm `clearChatHistory()` trước `window.location.assign` (một dòng, vì đăng xuất tải lại trang mà `sessionStorage` vẫn còn). Nút "Bắt đầu lại" (icon, `aria-label`) xoá và chào lại. Mọi truy cập `sessionStorage` bọc try/catch; lỗi → chạy không nhớ (BR-09).

**Điểm mở rộng (chỉ chừa chỗ):**
- Bước 17 (live chat): thêm `LiveStaffSource implements AnswerSource`; intent `talk-to-staff` hiện trả `soon`, sau chuyển `useChat` sang nguồn này. Interface có thể thêm `subscribe?(onReply)` cho tin đẩy từ máy chủ – thêm khi làm bước 17, không thêm trước.
- Bước 24 (AI): `withFallback(aiSource, scriptedSource)` – lỗi / hết hạn mức → gọi nguồn soạn sẵn, linh vật `sorry` một nhịp. Có `AbortSignal` sẵn trong `reply()` để huỷ khi người dùng hỏi câu mới.
- Bước 19 (guided tours): `ChatHeader` nhận prop `actions?: ReactNode` (bước này không truyền gì).

### 4.7 Accessibility, dark mode, mobile, vị trí nút

- **Hộp thoại:** dùng `Dialog` của `radix-ui` (đã có, cùng gói với `components/ui/dialog.tsx`), không thêm thư viện focus trap. Radix chỉ nằm ở tầng 1; trong lúc chunk tầng 1 đang tải hoặc lỗi, tầng 0 hiện `PanelShell` (không Radix). `< 640px`: `modal` = true, có `Dialog.Overlay` → giữ focus trong khung, khoá cuộn trang (BUG-CW-01), `aria-hidden` phần còn lại (AC-01.3). `≥ 640px` không render Overlay. `≥ 640px`: `modal={false}`, `onInteractOutside` gọi `preventDefault` (bấm ra trang không đóng khung, trang vẫn dùng được, AC-01.2). `role="dialog"`, `DialogTitle` sr-only "Trò chuyện với Rái Cá" (tên hiển thị "Rái Cá" là `<p>`/`<h2>`, không `h1`). `Esc` đóng (Radix lo cả khi không modal). `onOpenAutoFocus` → focus ô nhập. `ChatLauncher` **không** là `DialogTrigger` (nằm ở tầng 0, không kéo Radix); `ChatWidget` tự trả focus về nút nổi khi đóng. Chế độ modal tính lúc mở bằng `useMediaQuery("(min-width: 640px)")`; xoay / đổi cỡ khi đang mở thì đóng và mở lại ở chế độ mới (giữ hội thoại).
- **Thứ tự Tab** theo hiển thị: Bắt đầu lại → Đóng → tin nhắn (nút liên kết) → menu → ô nhập → Gửi. Vòng focus dùng `focus-ring` có sẵn. Nút nổi: `aria-label` "Mở trò chuyện với Rái Cá", `aria-expanded`, `aria-controls`.
- **Đọc màn hình:** danh sách tin là `<ol aria-label="Tin nhắn">` **không** có `aria-live`/`role="log"`; bong bóng đang chạy chữ có `aria-hidden="true"`. Khi chạy xong, `LiveAnnouncer` (một `div` sr-only `aria-live="polite"`) đặt toàn văn tin (kèm "Có liên kết: <nhãn>") – đọc đúng một lần (AC-05.2).
- **Dark mode:** chỉ dùng token Tailwind sẵn có (`bg-popover`, `text-popover-foreground`, `bg-muted` cho tin bot, `bg-primary text-primary-foreground` cho tin người dùng, `border`) nên đổi theo lớp `.dark` ngay khi đổi giao diện; 3D đọc `useResolvedTheme()` để đổi ánh sáng / màu. Không thêm màu chữ mới ngoài token đã đạt 4.5:1.
- **Kích thước:** `≥ 640px`: `fixed right-4`, rộng 380px (`max-w-[calc(100vw-2rem)]`), cao `min(600px, 100dvh - 96px)`, đáy cách nút nổi 8px. `< 640px`: `fixed inset-0`, cao theo `visualViewport.height` (biến `--chat-vh`, cập nhật khi bàn phím ảo bật / tắt, mặc định `100dvh`), có `env(safe-area-inset-*)`. Z-index: nút nổi `z-40` (ngang `BottomNav`, dưới overlay `Dialog`/`Sheet` `z-50` nên hộp thoại của trang phủ lên nút), khung máy tính `z-40`, khung điện thoại `z-50` (phủ `BottomNav`). Toast sonner ở `top-center` nên không đụng.
- **Vị trí nút nổi – đã kiểm code thật:**

| Thành phần sẵn có | Vị trí | Xử lý |
| --- | --- | --- |
| `BottomNav` (`components/layout/bottom-nav.tsx`) | `fixed bottom-0 z-40`, cao `3.5rem + safe-area`, `< 768px`, ẩn ở `/booking`, `/login`, `/register`, `/admin`, vai trò ADMIN | `fabBottomOffset` dùng lại `isBottomNavVisible(pathname, role)`; hiện thì nút cao thêm `3.5rem`. SSR `role = null` giống `BottomNav` nên không lệch hydrate |
| `MobileConfirmBar` (`features/booking/components/confirm-bar.tsx`) | `sticky bottom-0 z-10`, `< 1024px`, cao ~100px + khối lỗi (thay đổi) | `useBottomObstruction(ref)` (ResizeObserver) ghi `--sfc-bottom-bar` lên `<html>` theo chiều cao thanh khi thanh đang hiện (không kiểm "đang dính đáy" theo cuộn: cuối trang nút vẫn nằm trên chỗ của thanh), xoá khi unmount; nút nổi cộng biến này (AC-01.5). Sửa confirm-bar: thêm 1 ref + 1 hook |
| Kanban `/admin/tasks`, `/staff/tasks` (`board-columns.tsx`) | cột cuộn ngang 85vw, thẻ có thể nằm dưới nút | Trong `onDragStart` / `onDragEnd` / `onDragCancel` đặt / xoá `document.documentElement.dataset.dragging`; nút nổi `[data-dragging] &` → `opacity-0 pointer-events-none` khi đang kéo |
| Chân trang, phân trang cuối trang quản trị | nội dung sát góc dưới phải khi cuộn tới cuối | `ChatSpacer` cao 72px trong luồng (cùng cách `BottomNav` làm) để mọi thứ cuối trang cuộn lên được khỏi nút |
| `Sheet` đáy của lịch nhân viên, `Dialog` | `z-50` có overlay | overlay phủ nút nổi; không cần xử lý |
| Cột phải `/booking/new` ≥ 1024px | `lg:sticky lg:top-6`, bám trên | không bị nút che (nút ở đáy) |

Công thức: `bottom = 16px + env(safe-area-inset-bottom)`; `translateY(-(bottomNav ? 3.5rem : 0) - var(--sfc-bottom-bar, 0px))`; `right = 16px + env(safe-area-inset-right)`. Chuyển vị trí có `transition-transform` 150ms chỉ khi `motion-safe`.

## 5. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Three.js lọt vào JS ban đầu (import nhầm) → Lighthouse tụt | ESLint `no-restricted-imports` + test quét nguồn; kiểm tab Network ở AC-06.1; ngân sách tầng ở 4.4, đo khi build |
| Máy yếu giật, nóng máy | Ngưỡng chọn 2.5D ở 4.5 + FPS guard + `dpr ≤ 1.75` + canvas nhỏ 96–112px + dừng vòng vẽ khi đóng / tab ẩn |
| Parse ~1 MB JS khi bật 3D làm chậm thao tác đầu (INP) | Khung + 2.5D hiện trước, chunk 3D tải sau; mount `Canvas` trong `startTransition`; máy yếu không tải |
| Mất context WebGL (iOS khi thiếu RAM, chuyển app) | `webglcontextlost` → 2.5D, không thử lại trong tab |
| Rò rỉ GPU khi mở / đóng nhiều lần | Unmount `Canvas` khi đóng; dispose texture tự tạo; chỉ một `Canvas` tại một thời điểm |
| Nút nổi che nút của trang | Bảng 4.7: offset theo thanh đáy, biến `--sfc-bottom-bar`, ẩn khi kéo thẻ, `ChatSpacer` |
| Lệch hydrate do offset theo vai trò | SSR dùng `role = null` như `BottomNav`; offset đổi bằng transform (không CLS) |
| Bàn phím ảo che ô nhập trên điện thoại | Chiều cao theo `visualViewport`; không đổi `viewport` toàn site (`interactiveWidget`) vì ảnh hưởng thanh xác nhận đặt sân |
| Enter gửi giữa lúc gõ dấu (IME) | Bỏ qua khi `isComposing` |
| Nội dung trả lời lệch quy tắc thật | Số ghép từ hằng số; test so với hằng số và trang `/chinh-sach-huy-don` |
| XSS / chèn link qua ô nhập hoặc `sessionStorage` | Chỉ render chữ; bot lưu `intentId`; kiểm dạng bằng tay khi đọc (có test); allowlist link kiểu + lúc chạy |
| Lộ lịch sử chat cho người dùng sau trên cùng tab | `owner` trong bản lưu + xoá khi đăng xuất; lịch sử không chứa dữ liệu đơn (BR-07) |
| Trình đọc màn hình đọc từng chữ hoặc đọc 2 lần | Bong bóng đang chạy `aria-hidden`, chỉ `LiveAnnouncer` đọc, một lần |
| Đổi modal / không modal khi xoay màn hình | Đóng rồi mở lại theo chế độ mới, giữ hội thoại |
| Sentry nhiễu vì lỗi tải 3D trên mạng yếu | Lỗi tải chunk 3D không báo Sentry (đã có 2.5D); chỉ báo lỗi render ngoài dự kiến qua `report-error.ts` |

## 6. Kế hoạch test

Vitest + Testing Library, không E2E (bước 16). File thuần chạy `node`; component đặt `// @vitest-environment jsdom`. jsdom không có WebGL / `matchMedia` nên mặc định rơi vào 2.5D; phần 3D chỉ test logic (`rig.ts`) và việc đổi chế độ bằng mock `load3D`.

| File test | Kiểm |
| --- | --- |
| `lib/text.test.ts` | `foldVietnamese`: dấu thanh, `đ`, hoa thường, ký tự đặc biệt; `slugify` test cũ vẫn pass |
| `answers/match.test.ts` | AC-03.1, AC-03.2, AC-03.3, AC-03.5 (`<img …>` → fallback), hoà theo thứ tự menu, khớp nguyên từ, chỉ intent của vai trò (AC-02.5) |
| `answers/script.test.ts` | Menu từng vai trò đúng BR-05 (thứ tự, nhãn); mỗi intent ≤ 2 link, mọi link trong allowlist; nhãn / id không trùng; câu trả lời chứa số từ hằng số (1–4 giờ, 30 phút, 13 ngày, 2–12 tuần, 3 chuỗi, 24 giờ); `contact` không có số điện thoại / email |
| `answers/scripted-source.test.ts` | `greet` có / không tên; `reply` menu / text / talk-to-staff → `soon` |
| `links.test.ts` | `isAllowedHref` từ chối `//evil.com`, `javascript:`, `/admin/../x`, đường dẫn ngoài danh sách |
| `visibility.test.ts` | Ẩn ở `/staff/scan`, `/offline` (cả `/staff/scan/` có dấu `/`), hiện ở trang khác; offset có / không `BottomNav` theo vai trò |
| `history.test.ts` | JSON hỏng, sai `v`, `intentId` lạ, `owner` khác → rỗng / lọc; cắt 50; `sessionStorage` ném lỗi không làm hỏng |
| `conversation.test.ts` | Chuỗi GREET → ASK → REPLY_START → REPLY_DONE; ASK giữa lúc typing hiện hết tin cũ; RESET |
| `mascot/mascot-machine.test.ts` | Mọi cạnh của sơ đồ trạng thái, `holdMs` đúng, ASK thắng hẹn giờ |
| `mascot/expression.test.ts` | Đủ 7 trạng thái, giá trị trong khoảng; `damp` hội tụ, chặn dt; `mouthForChar` |
| `mascot/render-mode.test.ts` | Bảng quyết định 4.5 (từng điều kiện riêng), FPS guard (< 30 → slow, bỏ 500ms đầu) |
| `mascot/otter/three/rig.test.ts` | Tư thế đích theo trạng thái (tay vẫy ở wave, tai cụp ở sorry), reduced-motion không nhún |
| `components/chat-launcher.test.tsx` | `aria-label`, `aria-expanded`, không render ở trang ẩn, preload gọi khi focus |
| `components/chat-panel.test.tsx` | Mở → focus ô nhập; Esc / nút đóng → focus về nút nổi; Enter gửi, `isComposing` không gửi; rỗng → Gửi disabled; 200 ký tự → "Tối đa 200 ký tự"; tin `**đậm**` / `<img>` hiện nguyên văn; live region nhận toàn văn đúng 1 lần (fake timers); bấm tin đang chạy → hiện hết; reduced-motion → hiện ngay; "Bắt đầu lại" xoá lịch sử; chưa đăng nhập thấy menu khách, STAFF thấy thêm 2 mục |
| `mascot/mascot-stage.test.tsx` | `load3D` mock reject → vẫn 2.5D, không lỗi; resolve + `onReady` → hiện 3D; `onFailure("slow")` → 2.5D và ghi `sfc-chat-render` |
| `chat-widget.bundle.test.ts` | Quét nguồn: chỉ `mascot/otter/three/**` import `three` / `@react-three/*`; `chat-widget.tsx` không import tĩnh `chat-panel`; `app/layout.tsx` chỉ import `ChatWidget`; không có `dangerouslySetInnerHTML` trong `features/chat-widget/` |
| `features/booking/components/confirm-bar.test.tsx` (bổ sung) | Có thanh → `--sfc-bottom-bar` được đặt, unmount → xoá |

Kiểm tay (ghi trong test-cases của QA): Lighthouse Mobile 2 trang; Network không có chunk 3D trước khi bấm; 375px (toàn màn hình, bàn phím ảo); bàn phím; NVDA đọc tin một lần; sáng / tối; Chrome DevTools CPU 6× chậm → về 2.5D; Firefox tắt WebGL (`webgl.disabled`) → 2.5D; `/booking/new` 375px nút nằm trên thanh xác nhận.

## 7. Danh sách task

### Backend
Không có task. Không API, không migration, không đổi Postman.

### Frontend
- [ ] **FE-1** Thêm thư viện (mục 8); ESLint `no-restricted-imports` cho `three` / `@react-three/*` trừ `features/chat-widget/mascot/otter/three/**`; test `chat-widget.bundle.test.ts`.
- [ ] **FE-2** `lib/text.ts` `foldVietnamese` + test; `slugify.ts` dùng lại.
- [ ] **FE-3** `config.ts`, `links.ts`, `visibility.ts` + test.
- [ ] **FE-4** `answers/types.ts`, `answers/script.ts` (nội dung BR-06, Q3 theo quyết định chủ dự án) + `script.test.ts`.
- [ ] **FE-5** `answers/match.ts`, `answers/scripted-source.ts` + test.
- [ ] **FE-6** `history.ts` + test; `useLogout` gọi `clearChatHistory()`.
- [ ] **FE-7** `conversation.ts`, `use-chat.ts` (hẹn giờ thinking / typing, random tiêm được) + test.
- [ ] **FE-8** Lõi linh vật: `mascot/types.ts`, `expression.ts`, `mascot-machine.ts`, `render-mode.ts`, `use-mascot.ts` + test.
- [ ] **FE-9** `otter-badge.tsx` + `otter-flat.tsx` (2.5D, 7 trạng thái, reduced-motion, sáng / tối) theo Figma.
- [ ] **FE-10** `ChatWidget`, `ChatLauncher`, `ChatSpacer`, mount trong `app/layout.tsx`; `use-bottom-obstruction.ts` gắn vào `MobileConfirmBar`; cờ `data-dragging` trong `board-columns.tsx` + test.
- [ ] **FE-11** `ChatPanel` và các component con (Dialog modal / không modal, header, list, `TypingText`, menu, link, input, `LiveAnnouncer`, Bắt đầu lại, 4 trạng thái của khung) + test.
- [ ] **FE-12** `mascot-stage.tsx` + 3D: `otter-3d.tsx`, `otter-model.tsx`, `rig.ts` (dựng từ khối hình học, gaze, miệng, FPS guard, context lost, dispose) + test.
- [ ] **FE-13** Hoàn thiện mobile (`visualViewport`, safe-area), đối chiếu Figma ở 375px / 1280px, sáng / tối.
- [ ] **FE-14** Đo kích thước chunk + Lighthouse, ghi `docs/lighthouse.md`; chạy `npm run lint`, `typecheck`, `test`, `build`.

## 8. Thư viện mới

| Gói | Phiên bản (ghim chính xác) | Loại | Lý do |
| --- | --- | --- | --- |
| `three` | `0.187.0` (2026-10-30) | dependency | Dựng Rái Cá 3D từ khối hình học (đã chốt) |
| `@react-three/fiber` | `9.8.2` (2026-10-14) | dependency | Viết cảnh 3D bằng component React; bản 9 hỗ trợ React 19 (peer `react >=19 <19.4`, dự án đang `19.3.0`) |
| `@types/three` | `0.187.0` | devDependency | Kiểu TypeScript cho three (strict, không `any`) |

Không thêm: `@react-three/drei` (lý do ở 4.4), thư viện animation (damp tự viết + CSS), thư viện focus trap (Radix Dialog có sẵn), `@testing-library/user-event` (test hiện có dùng `fireEvent`). Lưu ý khi nâng React lên 19.4 sau này phải chờ R3F mở peer.

## 9. Figma (ui-designer)

Không thuộc 5 màn hình chính trong `docs/process.md`; chủ dự án đã chọn vẽ (progress.md bước 3). Cần:
1. **Concept linh vật – 3 phương án**, mỗi phương án nhìn chính diện + 3/4, cùng tỉ lệ đồ chơi (đầu ~55% chiều cao, khối tròn, không chi tiết nhỏ dưới 4px ở cỡ 96px): (A) rái cá tròn ôm bóng trước bụng; (B) đeo băng đô thể thao, bóng kẹp nách; (C) mặc áo đấu màu `primary` của site, bóng dưới chân. Kèm bảng màu sáng / tối.
2. **Bảng 7 biểu cảm** của phương án được chọn (idle, thinking, talking – 2 khung miệng, happy, sorry, wave, point), ghi rõ vị trí mí mắt / lông mày / miệng để khớp `FaceParams`.
3. **Khung widget**: nút nổi đóng (máy tính; 375px có `BottomNav`; 375px `/booking/new` trên thanh xác nhận); mở máy tính 380×600 sáng + tối; mở điện thoại 375px toàn màn hình (thường + khi bàn phím bật); các trạng thái trong khung: đang tải, lỗi tải, đang nghĩ, đang trả lời, "chưa hiểu", có nút liên kết.

## 10. Trả lời câu hỏi mở của BA (đề xuất Tech Lead, chủ dự án chốt)

- **Q1 – Trang không hiện widget:** chỉ `/staff/scan` và `/offline` như BA. Không ẩn thêm: `/login`, `/register` không có thanh đáy và form nằm giữa nên nút không che gì; `/booking/new` đã xử lý bằng `--sfc-bottom-bar` (AC-01.5); Kanban ẩn nút khi đang kéo + `ChatSpacer`. Danh sách nằm ở `HIDDEN_PATHS` trong `config.ts`.
- **Q2 – "Gặp nhân viên":** hiện và trả "sắp có" như BA. Không tốn thêm (một intent `mood: "sorry"`), cho người xem demo thấy lộ trình bước 17, và là chỗ nối `LiveStaffSource` sau này.
- **Q3 – "Liên hệ":** chọn **(a)**: "Địa chỉ và giờ mở cửa xem trên trang từng cụm sân; góp ý hoặc hỏi về dữ liệu cá nhân theo mục Liên hệ của Chính sách bảo mật", nút "Tìm cụm sân" (`/venues`) và "Mục Liên hệ" (`/chinh-sach-bao-mat#lien-he`). Không bịa số điện thoại / email (dễ bị hiểu là thật), khớp trang chính sách đang có, BR-07 chỉ cho liên kết nội bộ nên không link thẳng GitHub.
- **Q4 – Nhân viên / Quản lý:** hiện cho cả 3 vai trò như BA. Chi phí chỉ là dữ liệu trong `script.ts`; widget đã có ở khu `/staff`, `/admin` thì để trống menu vai trò sẽ lạ. Xem QT-1 về thành phần menu.
- **Q5 – Lời chào tự động:** chỉ mở khi người dùng bấm, như BA. Tự bật sẽ phải tải tầng 1 lúc tải trang (ảnh hưởng Lighthouse), che nội dung trên 375px, và làm phiền người quay lại.

### Câu hỏi kỹ thuật thêm
- [x] **QT-1 – Menu Nhân viên / Quản lý:** BR-05 ghi "thêm" nhưng chưa rõ Quản lý có cả 2 mục của Nhân viên không. Đề xuất: Nhân viên = 2 mục riêng + 7 mục chung; Quản lý = 2 mục quản lý + 7 mục chung (không kèm mục nhân viên, menu ≤ 9 nút). Mục chung vẫn giữ vì nhân viên hay phải trả lời khách về đặt sân / huỷ đơn.
- [x] **QT-2 – Mở lại khung sau khi tải lại trang:** đề xuất **không** (chỉ giữ lịch sử, khung đóng), vì tự mở lúc tải trang sẽ kéo chunk tầng 1–2 vào lần tải đầu. Chuyển trang trong app vẫn giữ trạng thái mở (AC-01.4).
- [x] **QT-3 – Ngưỡng máy yếu:** chốt `hardwareConcurrency ≤ 4` (BA gợi ý ≤ 2) và thêm `saveData`. Nếu chủ dự án muốn nhiều máy được xem 3D hơn thì hạ về ≤ 2; FPS guard vẫn bảo vệ máy chậm.

## 11. Quyết định kiến trúc

[ADR-0016 – Widget chat: tải theo 3 tầng, linh vật là skin, nguồn trả lời thay được](../../adr/0016-widget-chat-tai-theo-tang-linh-vat-va-nguon-tra-loi-thay-duoc.md). Ảnh hưởng bước 17, 19, 24 và mọi trang (widget mount ở layout gốc).

> **Chủ dự án duyệt 2026-11-29:** theo đề xuất – Q1 chỉ ẩn `/staff/scan`, `/offline`; Q2 hiện "Gặp nhân viên", trả "sắp có"; Q3 phương án (a); Q4 cả 3 vai trò; Q5 chỉ mở khi bấm; QT-1 mỗi vai trò 2 mục riêng + 7 mục chung; QT-2 tải lại không tự mở khung; QT-3 ngưỡng `hardwareConcurrency ≤ 4` + `saveData`.
