# BÁO CÁO KIỂM ĐỊNH HỆ THỐNG — `ToanTrungMar_V2_Independent`

> **Ngày kiểm định:** 28/11/2026  
> **Phạm vi:** Toàn bộ hệ thống V2 (`ToanTrungMar_V2_Independent`) trước khi triển khai thực tế (~50 thành viên). Không sửa code nghiệp vụ, không đụng V1 `ToanTrungMar`, không đẩy code/deploy, không gọi AI tính phí, không gửi email thật.  
> **Nguyên tắc:** Mọi kết luận đều dựa trên mã nguồn thực tế và kết quả chạy lệnh trực tiếp. Không sử dụng báo cáo cũ để kết luận và **không tuyên bố "toàn hệ thống không còn lỗi"**.

---

## PHẦN 0: BẢNG ÁP DỤNG SKILL THỰC TẾ

| Skill | Đường dẫn `SKILL.md` | Đã áp dụng vào việc gì | Lệnh / thao tác kiểm tra | Bằng chứng kết quả |
|---|---|---|---|---|
| `frontend-design` (custom) | `c:\ToanTrungMar_Ready_20261105\.agents\skills\frontend-design\SKILL.md` | Đọc đầy đủ và rà soát tính thống nhất giao diện, bảng dữ liệu, modal mobile, định dạng tiền tệ (`₫`/VND), ngày giờ, toast, trạng thái "Chưa kết nối" trên Dashboard & M01–M05 | Rà soát trực tiếp mã nguồn `apps/web/src/modules/*`, `dashboard/page.tsx`, `settings/page.tsx`, `profile/page.tsx`, `core/format/money.ts` | Phát hiện 1 lỗi P1 hiển thị sai trạng thái KPI Ads (`dashboard/page.tsx:837-839`), 2 lỗi tràn bảng/modal mobile (`EnterpriseGovernancePanel.tsx:395`, `LeadRiskAndFraudModals.tsx:73`), `core/format/money.ts` chưa được dùng (0 import), toast phân mảnh |
| `modern-web-guidance` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\modern-web-guidance\SKILL.md` | Đọc và chạy CLI tra cứu chuẩn bảng responsive (`responsive-table`) để đối chiếu với các bảng dữ liệu trong V2 | `npx -y modern-web-guidance@latest search "responsive data table" --skill-version 2026_11_09-5bcc021b` và `retrieve "responsive-table"` | CLI trả về hướng dẫn `responsive-table` (sticky header, `overflow-x-auto`, `tabindex="0"`, `role="region"`). Đối chiếu phát hiện 3 bảng bọc `overflow-hidden` thiếu `overflow-x-auto` (`EnterpriseGovernancePanel.tsx:395,482`, `profile/page.tsx:471`) |
| `vercel-react-best-practices` (custom) | `c:\ToanTrungMar_Ready_20261105\.agents\skills\vercel-react-best-practices\SKILL.md` | Đọc đầy đủ và rà soát waterfall, code-splitting, race condition khi đổi bộ lọc (`AbortController`), cache invalidation giữa các tab, lỗi hydration SSR | Rà soát `data-sync-bus.ts`, `client.ts`, `WorkspaceShell.tsx`, `AiDesignWorkspace.tsx`, `LeadsWorkspace.tsx`, `TrackingWorkspace.tsx`, `ReportsWorkspace.tsx`, `dashboard/page.tsx` | Phát hiện 4 lỗi P1: hở cache `BroadcastChannel` (`data-sync-bus.ts:125-133`), `SectionErrorBoundary` bị kẹt khi chuyển trang (`WorkspaceShell.tsx:1211`), 30+ chỗ lệch múi giờ hydration SSR, M05 thiếu `AbortController` khi polling 2.5s (`AiDesignWorkspace.tsx:630-675`) |
| `postgres-neon-prisma-audit` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\postgres-neon-prisma-audit\SKILL.md` | Đọc đầy đủ và rà soát schema song song SQLite/PostgreSQL, index, Neon pooler/`directUrl`, migration, N+1, truy vấn không giới hạn, backup/restore | Đối chiếu 6 file `prisma/models/*.prisma` vs `prisma-postgres/models/*.prisma`, `migration.sql`, `migrate-deploy.js`, `settings/backup/route.ts`, `durable-lease.ts`, các service M01–M05 | Phát hiện **2 lỗi P0**: backup PostgreSQL bỏ sót 13/26 bảng & báo giả `restoreVerified: true` (`settings/backup/route.ts:319-386`); **26 composite index bị thiếu hoàn toàn trên PostgreSQL** (`prisma-postgres/`). Phát hiện thêm 4 lỗi P1 (thiếu `directUrl`, migration không có transaction/advisory lock, lease không atomic, `findMany` không giới hạn) |
| `security-rbac-audit` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\security-rbac-audit\SKILL.md` | Đọc đầy đủ và rà soát 58 API routes về xác thực, RBAC/IDOR, upload, XSS, CSV/XLSX formula injection, rate limit, secret hygiene | Quét tĩnh + đọc chi tiết từng route trọng yếu (`price-check-alerts`, `design/asset-file`, `workers/[jobCode]/run`, `reports/export`, `leads/[id]`, `leads/[id]/attachments`, `reports/shared-files`, `core/http/index.ts`) | Phát hiện **5 lỗi P1 bảo mật**: IDOR ảnh cảnh báo dò giá (`price-check-alerts/route.ts:20-48`), vượt quyền đọc `leads/` gồm `quote_doc` qua `design/asset-file` (`access-control.ts:78-90`), leo thang quyền chạy Worker (`workers/[jobCode]/run/route.ts:38-41`), CSV Formula Injection (`04-reports/service.ts:1295`), giả mạo `X-Forwarded-For` vượt rate limit + 26 route ghi thiếu rate limit |
| `toantrung-system-audit` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\toantrung-system-audit\SKILL.md` | Đọc đầy đủ và chạy script quét tự động toàn hệ thống | `node c:\ToanTrungMar_Ready_20261105\.agents\skills\toantrung-system-audit\scripts\run-v2-audit.mjs` | Quét 306 file TS: `0` explicit `any`, `0` empty catch, `0` leak `NEXT_PUBLIC_*`, `16` file >1.500 dòng, `58` API routes (0 thiếu auth, 26 thiếu rate limit), `26/26` tên model khớp, `6/6` nhánh Git cách ly chuẩn |
| `toantrung-fullstack-standards` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\toantrung-fullstack-standards\SKILL.md` | Đọc và đối chiếu quy tắc thống nhất FE–BE–DB, chuẩn nhãn tiếng Việt, BigInt/VND, múi giờ `+07:00`, chuẩn API | Đối chiếu giữa `packages/contracts`, `apps/api/src/modules/*`, `apps/web/src/modules/*` | Tổng hợp đầy đủ danh mục lệch FE–BE–DB tại Mục D (L3 spam, key `gmail_lead_sync_config_v1`, định nghĩa `validAdLeads`, định dạng tiền tệ/ngày giờ, ẩn danh `DESIGNER`) |
| `systematic-debugging` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\systematic-debugging\SKILL.md` | Đọc đầy đủ và áp dụng truy vết ngược chuỗi gọi đầy đủ (Entry → Service → DB → Response) cho từng bất thường tìm thấy | Truy vết từ FE xuống DB cho các lỗi L3 spam, GA4 `sessions` fallback, `BroadcastChannel` stale cache, `restoreVerified: true` | Xác nhận chính xác nguyên nhân gốc kèm số dòng code cho từng lỗi trong Bảng B |
| `verification-before-completion` | `c:\ToanTrungMar_Ready_20261105\.agents\skills\verification-before-completion\SKILL.md` | Đọc đầy đủ và chạy tươi toàn bộ lệnh kiểm chứng có trong dự án, chỉ báo cáo số liệu quan sát trực tiếp | Chạy `check:docs`, `test:tooling`, `lint --quiet`, `typecheck`, `test:core`, `test:modules`, HTTP probe `localhost:3000` | `check:docs` PASS, `test:tooling` 36/36 (3 skip symlink Windows), `lint` 0 lỗi, `typecheck` 4/4 PASS, `test:core` 129/129 PASS, `test:modules` 58/58 PASS; ghi rõ `npm run build` chưa chạy lại vì dev server đang khóa `.next` |
| `webapp-testing` (custom) | `c:\ToanTrungMar_Ready_20261105\.agents\skills\webapp-testing\SKILL.md` | **ĐÃ ĐỌC — CHƯA CHẠY ĐƯỢC TRÊN TRÌNH DUYỆT THẬT** | Kiểm tra `require.resolve('@playwright/test')` → `NOT INSTALLED`; subagent trình duyệt báo Chrome không bật remote debugging (`DevToolsActivePort` không tồn tại) | **Không đánh dấu đã kiểm thử trình duyệt thật.** Đã bù bằng kiểm chứng HTTP trực tiếp trên `http://localhost:3000` (`/api/v1/health` 200, `/login` 200, 7/7 API bảo vệ trả 401). Mọi kiểm tra trực quan đa màn hình (desktop/tablet/mobile) hiện ở trạng thái **Chưa kiểm chứng trên trình duyệt thật** |

---

## PHẦN 1: XÁC MINH MÔI TRƯỜNG & STACK THỰC TẾ

- **Framework & Runtime:** Next.js `14.2.35` (App Router), React `18.3.1`, TypeScript `~5.7.3`, Tailwind CSS `^3.4.17`, Zod `^3.24.2`, Lucide React `^0.468.0`, ESLint `^9.39.5`, Prettier `^3.10.1`.
- **ORM & Database:** Prisma `5.22.0` (song song 2 schema: SQLite tại `packages/database/prisma/` và PostgreSQL tại `packages/database/prisma-postgres/`).
- **Môi trường đang chạy cục bộ (đã che bí mật):**
  - `.env` (gốc), `apps/web/.env`, `packages/database/.env` đều đang trỏ `DATABASE_URL` dạng `file:` (**SQLite cục bộ**, `isPooler=False`, `sslRequired=False`).
  - **Cảnh báo cấu hình local:** `SESSION_SECRET` trong `.env` gốc (độ dài 68) và `apps/web/.env` (độ dài 49) đang **khác nhau**; `DATABASE_URL` ở gốc dài 24 ký tự (đường dẫn tương đối) còn ở `apps/web/.env` dài 106 ký tự. Cần thống nhất khi cấu hình môi trường.
  - `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` đã đặt ở local; `GEMINI_API_KEY`, `WEBHOOK_SECRET`, `GMAIL_PUSH_VERIFICATION_TOKEN`, `PUBLIC_WEBHOOK_BASE_URL` chưa đặt trong `.env` gốc (cấu hình AI cục bộ nằm trong `storage_independent_v2/config/multi-ai-providers.json`).
- **Blueprint triển khai hiện có (`render.yaml`):** Cấu hình triển khai trên Render gói `starter` (1 instance, Persistent Disk 5GB gắn tại `/data`, dùng **SQLite** `file:/data/independent_v2.db`, `STORAGE_ROOT=/data/storage`, `BACKUP_ROOT=/data/storage/backups`). Chưa có cấu hình Neon PostgreSQL thực tế trong `render.yaml`.

---

## PHẦN 2: BẢN ĐỒ HỆ THỐNG

### 2.1 Trang Frontend (13 routes)
- **Đang hoạt động với dữ liệu thật (11 trang):** `/`, `/login`, `/dashboard`, `/leads`, `/tracking`, `/reports`, `/notifications`, `/profile`, `/settings`, `/admin/brand`, `/admin/users`.
- **Hỗn hợp dữ liệu thật + giả lập/fallback (2 trang):**
  - `/ads`: GSC/Ads/Trends chạy dữ liệu thật; riêng nút xuất bản WordPress là **giả lập (`SIMULATED_CMS`)**.
  - `/design`: Có mã gọi Cloud AI thật (Google Imagen/Gemini, OpenAI) và chế độ dựng phối cảnh Homography cục bộ (`fast_composite`), fallback `local_sandbox` khi thiếu key.

### 2.2 API Routes (58 routes dưới `apps/api/src/app/api/v1/`)
- **Đang hoạt động với dữ liệu thật:** 51 routes (Auth, Google OAuth, Leads, Tracking, Ads/SEO/Trends, Reports/DOCX/Excel, Design, Users, Profile, Notifications, Settings, System/SSE).
- **Đã có code nhưng chưa cấu hình ở local:** 3 routes (`leads/gmail-push`, `tracking/webhook`, `tracking/touchpoint` — fail-closed 503 ở production nếu thiếu secret).
- **Giả lập / Mock một phần:** 1 route (`ads/articles/[id]` nhánh `publish_now` gọi `SIMULATED_CMS`).
- **Lỗi cấu trúc / bảo mật cần sửa:** 3 routes trọng điểm (`admin/governance` hardcode worker `|| true`, `workers/[jobCode]/run` sai phân quyền, `leads/price-check-alerts` lỗ hổng IDOR) + 26 route ghi thiếu rate limit.

### 2.3 Background Jobs / Schedulers (khởi động qua `apps/web/src/instrumentation.ts`)
| Job / Scheduler | Lịch chạy | Chống chạy chồng | Trạng thái |
|---|---|---|---|
| `ensureGoogleOAuthKeepAliveStarted` | Định kỳ giữ token OAuth | In-memory | Đang hoạt động |
| `ensureGmailAutoSyncPollerStarted` | Polling mỗi 15s (tôn trọng `pollIntervalSec=30s`) | Có `acquireDurableJobLease` (TTL 90s, chưa atomic trên multi-instance) | Đang hoạt động |
| `ensureTrackingBackgroundSchedulerStarted` | 02:00 / 11:00 / 17:00 VN + catch-up 15 phút | Chỉ in-memory (`__trackingSyncInFlight`) | Đang hoạt động (rủi ro chạy chồng nếu chạy tay song song) |
| `ensureM02M04BackgroundWarmerStarted` | Làm ấm cache GA4/M02-M04 | In-memory | Đang hoạt động |
| `ensureInternalWorkersSchedulerStarted` | SEO publish (5 phút — **SIMULATED_CMS**), GCLID retry (60 phút), Quá hạn báo giá (08:00 VN) | Chỉ cờ boolean in-memory | **Chưa hoàn thiện** (thiếu lịch tự dọn `userSession` định kỳ!) |

### 2.4 Tích hợp ngoài
- **Hoạt động thật (có OAuth/API thật):** Google OAuth 2.0 (AES-256-GCM vault), GA4 Admin & Data API, Google Search Console (GSC), Gmail API (Poller).
- **Đã có code, chưa xác minh end-to-end trong đợt này:** Google Ads API (phụ thuộc Developer Token/Customer ID), Google Trends (RSS/Autocomplete/CSV thật; SerpApi tùy chọn), Gemini/OpenAI Image (không gọi tính phí trong đợt kiểm định này).
- **Chưa cấu hình ở local:** Gmail Pub/Sub Push, Website/GTM Webhook.
- **Giả lập (Mock):** WordPress CMS Publish (`03-keywords-ads/service.ts:896-909` — 0 HTTP call).

---

## PHẦN 3: KẾT QUẢ KIỂM CHỨNG TỰ ĐỘNG & ĐO ĐẠC THỰC TẾ

### 3.1 Bộ lệnh kiểm chứng dự án (chạy mới trực tiếp ngày 28/11/2026)
| Hạng mục | Lệnh chạy | Kết quả | Ghi chú |
|---|---|---|---|
| Tài liệu & link nội bộ | `npm run check:docs` | **PASS** (EXIT 0) | 36 Markdown, 102 link, 25 JSON, 5 task |
| Tooling quản trị nhánh | `npm run test:tooling` | **PASS** (36/36, 3 skip) | 3 test symlink bị skip do Windows không bật quyền Admin |
| ESLint | `npm run lint -- --quiet` | **PASS** (0 lỗi) | Còn cảnh báo (warnings), 0 errors |
| TypeScript | `npm run typecheck` | **PASS** (4/4 workspace) | `contracts`, `database`, `api`, `web` đều 0 lỗi |
| Core Test Suite | `npm run test:core` | **PASS** (129/129) | 0 fail, 0 skipped |
| Module Test Suite (M01–M05) | `npm run test:modules` | **PASS** (58/58) | M01(12), M02(12), M03(11), M04(11), M05(12) |
| Production Build | `NODE_ENV=production npm run build` | **CHƯA CHẠY LẠI** | Dev server đang chạy ở cổng 3000 (khóa `.next` trên Windows). Cần dừng dev server trước khi chạy build nghiệm thu |
| Browser E2E (Playwright / Chrome) | `webapp-testing` | **CHƯA KIỂM CHỨNG** | `@playwright/test` chưa cài trong repo; Chrome remote debugging chưa mở |
| Load Test (50 người đồng thời) | Chưa có kịch bản tải | **CHƯA KIỂM CHỨNG** | Chưa đo p50/p95 dưới tải 50 người dùng đồng thời — **không kết luận đủ tải** |

### 3.2 Đo phản hồi trực tiếp trên `http://localhost:3000` (Next.js dev mode, SQLite cục bộ)
- `GET /api/v1/health`: HTTP `200` (`275–348ms`, `dbLatencyMs: 4ms`, `database: ok`, `storage: ok`)
- `GET /login`: HTTP `200` (`360–422ms`)
- 7/7 API bảo vệ (`/leads`, `/tracking`, `/ads`, `/reports`, `/design`, `/admin/governance`, `/users`) khi chưa đăng nhập: đều trả HTTP `401` (`150–269ms`).
- *Lưu ý:* Đây là tốc độ khi 1 người gọi ở chế độ dev; khi dev server đang biên dịch nóng song song với chạy test nặng, request đầu tiên có thể vượt 5 giây.

---

## PHẦN 4: BÀN GIAO CHÍNH THỨC (MỤC A – F)

### A. KẾT LUẬN TỔNG THỂ

> **KẾT LUẬN: ĐỦ ĐIỀU KIỆN STAGING — CHƯA ĐỦ ĐIỀU KIỆN LÊN SERVER PRODUCTION CHO 50 THÀNH VIÊN.**  
> *(Có thể **pilot nội bộ nhóm nhỏ ≤10–15 người** trên 1 server có Persistent Disk **SAU KHI** xử lý xong 2 lỗi P0 và nhóm lỗi bảo mật/nghiệp vụ P1 bên dưới.)*

**Lý do chính không thể đưa lên production ngay:**
1. **Rủi ro mất dữ liệu (P0):** Backup trên PostgreSQL hiện bỏ sót 13/26 bảng, không có script phục hồi JSON snapshot nhưng lại báo giả `restoreVerified: true`; 26 composite index quan trọng bị thiếu hoàn toàn trên PostgreSQL.
2. **Lỗ hổng bảo mật phân quyền (P1):** Có lỗ hổng IDOR tải ảnh chat dò giá của Sales khác, lỗ hổng `DESIGNER` vượt quyền đọc file `leads/` (gồm cả `quote_doc`), lỗ hổng `ADS` kích hoạt được Worker xuất bản SEO/hệ thống, CSV Formula Injection, và giả mạo `X-Forwarded-For` vượt qua rate limit.
3. **Sai lệch nghiệp vụ dễ gây hiểu nhầm cho ban lãnh đạo (P1):** WordPress publish chỉ là giả lập nhưng báo đã xuất bản; GA4 fallback thay `sessions` bằng `activeUsers`; L3 spam `pending_confirm` tự mâu thuẫn giữa log và công thức lọc; ghi chú Lead chưa chặn giá tiền và xuất thẳng ra Excel; nút `simulate_webhook` ghi thẳng dữ liệu giả vào bảng `leads` thật.
4. **Chưa kiểm chứng tải 50 người dùng đồng thời & trình duyệt thật (Desktop/Tablet/Mobile):** Chưa có bằng chứng thực nghiệm ở tải 50 người hoạt động cùng lúc và chưa chạy Playwright/Chrome thực tế.

---

### B. BẢNG LỖI CHI TIẾT

| ID | Mức độ | Module | Hiện tượng | Cách tái hiện | Bằng chứng (`file:dòng`) | Ảnh hưởng | Hướng sửa | Cách nghiệm thu |
|---|---|---|---|---|---|---|---|---|
| **ERR-01** | **P0** | DB / Backup | Backup PostgreSQL chỉ xuất 13/26 bảng, không có công cụ restore nhưng vẫn báo `restoreVerified: true` | Chạy `POST /api/v1/settings/backup` trên môi trường PostgreSQL | `apps/api/src/app/api/v1/settings/backup/route.ts:319-386`, `scripts/restore-postgres.ps1:1-36` | Mất 50% bảng dữ liệu (`auditLog`, `platformDailyMetric`, `leadActivity`, `seoKeyword`, `aiUsageLog`...) khi gặp sự cố; tạo cảm giác an toàn giả | Dùng `pg_dump --format=custom` + lưu offsite (S3/R2 hoặc Neon PITR) và chỉ đặt `restoreVerified: true` sau khi restore thử thành công vào DB tạm đủ 26 bảng | Chạy backup + restore vào DB tạm, đối chiếu số dòng 26/26 bảng khớp 100% |
| **ERR-02** | **P0** | DB / Neon | Thiếu hoàn toàn **26 composite index** nóng trên PostgreSQL (chỉ có trên SQLite) | So sánh `@@index` giữa `prisma/models/*.prisma` và `prisma-postgres/models/*.prisma` + `migration.sql` | `packages/database/prisma-postgres/models/*.prisma`, `packages/database/prisma-postgres/migrations/20261124000000_0001_postgres_full_schema/migration.sql`, `packages/database/src/index.ts:94-155` | Khi chuyển sang Neon PostgreSQL với 50 người dùng, truy vấn Lead/Metrics/Reports/Notifications bị full table scan, chậm nặng & nghẽn pool | Đồng bộ đủ 26 `@@index` sang `prisma-postgres/models/*.prisma`, tạo migration bổ sung và thêm check parity index vào CI | Kiểm tra `\di` trên PostgreSQL sau migrate có đủ 26 index; chạy CI parity PASS |
| **ERR-03** | **P1** | BE / Bảo mật (M01) | **IDOR:** Sales hoặc Designer bất kỳ tải được ảnh chat cảnh báo dò giá của Lead thuộc Sales khác | Đăng nhập `SALES` A, gọi `GET /api/v1/leads/price-check-alerts?downloadAlertId=<id_cua_Sales_B>` | `apps/api/src/app/api/v1/leads/price-check-alerts/route.ts:20-48` | Lộ thông tin khách hàng/giá giữa các Sales | Join `lead`, kiểm tra quyền sở hữu giống `leads/attachments/[attachmentId]/route.ts:54-76`, thêm header `Content-Security-Policy: default-src 'none'; sandbox` | Test tích hợp: Sales A gọi `downloadAlertId` của Sales B nhận `403 Forbidden` |
| **ERR-04** | **P1** | BE / Bảo mật (M05/M01) | `DESIGNER` (và `BOD`/`SALES_LEAD`) đọc được mọi file trong `leads/` (kể cả `quote_doc` bị cấm) qua `design/asset-file` | Đăng nhập `DESIGNER`, gọi `GET /api/v1/design/asset-file?key=leads/<ten_file>` | `apps/api/src/modules/05-ai-design/access-control.ts:78-90`, `apps/api/src/app/api/v1/design/asset-file/route.ts:28-37` | Vượt rào bảo mật tài liệu báo giá (`PRICE_DOCUMENT_RESTRICTED`) và ranh giới Lead có DesignRequest | Tra cứu `leadAttachment` trong DB: chặn tuyệt đối `quote_doc`, bắt buộc `DESIGNER` chỉ tải file của Lead có `DesignRequest` | Test tích hợp: `DESIGNER` gọi `design/asset-file` với `quote_doc` hoặc Lead không có thiết kế trả `403` |
| **ERR-05** | **P1** | BE / Bảo mật (Workers) | Leo thang quyền chạy Worker: `ADS` và `MKT_STAFF` gọi được `SEO_SCHEDULED_PUBLISH`, `GMAIL_LEAD_SYNC`, `SESSION_CLEANUP`, `ALL_JOBS` | Đăng nhập `ADS`, gọi `POST /api/v1/workers/SEO_SCHEDULED_PUBLISH/run` | `apps/api/src/app/api/v1/workers/[jobCode]/run/route.ts:38-41`, `packages/contracts/src/common/index.ts:70-92` | Phá vỡ quy tắc UC05 A4 (`ADS` chỉ được đọc SEO) và cho phép nhân sự thường chạy job quản trị hệ thống | Phân quyền chi tiết theo từng `jobCode` (Admin-only cho job hệ thống, MKT_LEAD/ADMIN cho SEO publish) | Test tích hợp: `ADS` gọi `SEO_SCHEDULED_PUBLISH` và `ALL_JOBS` trả `403` |
| **ERR-06** | **P1** | BE / Bảo mật (M04) | **CSV Formula Injection** khi xuất báo cáo CSV | Tạo Lead có tên công ty bắt đầu bằng `=HYPERLINK(...)` hoặc `+cmd|...`, sau đó gọi `GET /api/v1/reports/export?format=csv` | `apps/api/src/modules/04-reports/service.ts:1295-1301, 1464-1483` | Khi nhân sự/BOD mở file CSV bằng Excel có thể thực thi công thức độc hại | Áp dụng `sanitizeForFormulaInjection` (đã có trong `xlsx-builder.ts`) bên trong `escapeCsvCell` | Unit test xác nhận ô bắt đầu bằng `=`, `+`, `-`, `@` được tiền tố `'` trước khi xuất CSV |
| **ERR-07** | **P1** | BE / Bảo mật (Rate Limit) | Giả mạo header `X-Forwarded-For` vượt qua toàn bộ rate limit + **26 route ghi thiếu rate limit** | Gửi request kèm `X-Forwarded-For: 1.2.3.<random>` vào `/api/v1/auth/login` hoặc spam `POST /api/v1/profile` (đổi mật khẩu), `POST /api/v1/design/[id]` | `apps/api/src/core/http/index.ts:58-65` và 26 mutating routes (gồm `design/[id]`, `ads/seo-reports`, `leads/[id]/attachments`, `leads/export`, `profile`, `reports/shared-files`) | Cho phép brute-force mật khẩu, xả request AI tốn tiền, spam upload 100MB | Đọc IP tin cậy từ hop proxy cuối/header nền tảng + lockout theo `userId`/`identifier`; gắn `enforceMutationRateLimit` cho cả 26 route ghi | Test chứng minh đổi `X-Forwarded-For` vẫn bị chặn 429; 0 route ghi thiếu rate limit trong `run-v2-audit.mjs` |
| **ERR-08** | **P1** | DB / Neon | Thiếu `directUrl` cho Neon và `migrate-deploy.js` chạy DDL ngoài transaction, không có `pg_advisory_lock` | Đọc cấu hình schema PG và script migrate | `packages/database/prisma-postgres/schema.prisma:8-11`, `packages/database/scripts/migrate-deploy.js:89-182` | Migration đứt giữa chừng để lại bảng lỗi nửa vời; 2 lần deploy chồng nhau gây xung đột DDL | Thêm `directUrl = env("DIRECT_URL")`, bọc từng file migration trong transaction + `pg_advisory_lock` | Chạy `migrate:deploy` trên PostgreSQL sạch và chạy lặp lại 2 lần liên tiếp thành công, kiểm tra rollback khi 1 câu SQL lỗi |
| **ERR-09** | **P1** | DB / Jobs | Khóa chạy nền (`acquireDurableJobLease`) không atomic trên đa tiến trình + ghi đè lẫn nhau ở `SystemSetting` JSON | 2 tiến trình gọi đồng thời `acquireDurableJobLease` hoặc `appendGmailIntakeAuditLogs` / `saved-views` | `apps/api/src/core/jobs/durable-lease.ts:41-86`, `gmail-sync.service.ts:340-357`, `saved-views/route.ts:88-181` | Hai job chạy chồng nhau khi scale; mất log hoặc mất saved view khi 2 người lưu cùng lúc | Chuyển lease sang bảng riêng với `INSERT ... ON CONFLICT DO UPDATE WHERE expires_at < NOW()`; tách bảng riêng cho audit log/saved views | Test đồng thời 2 promise gọi lease chỉ 1 bên giành được quyền chạy |
| **ERR-10** | **P1** | DB / M04 | Nút `simulate_webhook` trong Admin Governance ghi thẳng Lead `[SANDBOX TEST]` vào bảng `leads` thật | Gọi `POST /api/v1/admin/governance` với `action: 'simulate_webhook'` | `apps/api/src/app/api/v1/admin/governance/route.ts:374-465` | Làm sai lệch số liệu Lead thật, kích hoạt chia Lead & thông báo cho Sales thật, làm bẩn báo cáo M04 | Thêm cột `isSandbox` (hoặc chặn `simulate_webhook` ở `NODE_ENV=production` / chạy dry-run rollback) và lọc `isSandbox: false` ở mọi báo cáo | Chạy `simulate_webhook` không làm tăng tổng Lead thật trên Dashboard/M04 |
| **ERR-11** | **P1** | DB / M04 | Truy vấn `findMany` không giới hạn (`take`) + bắn đồng thời 15 truy vấn trong 1 `Promise.all` | Mở trang Báo cáo M04 với phạm vi "Toàn thời gian" khi DB lớn | `apps/api/src/modules/04-reports/service.ts:318-488`, `m04-spec.service.ts:323-510`, `02-tracking-sync/m02-spec.service.ts:223-312` | Ngốn RAM Node.js và làm cạn connection pool Neon khi 50 người mở báo cáo cùng lúc | Thay bằng `groupBy`/`aggregate` ở tầng DB, dùng `select` tối giản và giới hạn khoảng thời gian/số dòng | Đo lại số query và bộ nhớ trên bộ dữ liệu 10.000 Lead, latency p95 < 1s |
| **ERR-12** | **P1** | Nghiệp vụ M01 | Mâu thuẫn công thức L3 với Spam trạng thái `pending_confirm` | Đánh dấu 1 Lead Ads là spam không tự loại trừ (`pending_confirm`) rồi kiểm tra số L3 | `apps/api/src/modules/01-leads/service.ts:1410,1419-1420` vs `packages/contracts/src/common/index.ts:458-486` | Log ghi `"loại khỏi L2, giữ ở L3"` nhưng `isL3Effective` yêu cầu `!lead.isSpam` nên loại ngay khỏi L3 — sai lệch số liệu Ads | Chốt 1 định nghĩa duy nhất theo BA giữa `service.ts` và `contracts/common/index.ts` | Unit test kiểm chứng trạng thái `pending_confirm` khớp giữa log, L2 và L3 |
| **ERR-13** | **P1** | Nghiệp vụ M01 | Lọt nội dung giá tiền/đơn giá qua ghi chú Lead (`initialNote`, `add_note`, `updateLeadInformation`) và xuất thẳng ra Excel | Nhập `"Báo giá 250 triệu"` vào ô ghi chú khi tạo Lead hoặc `add_note`, sau đó xem danh sách & xuất Excel | `apps/api/src/modules/01-leads/service.ts:754,1021,1207,1282`, `leads/[id]/route.ts:130-150`, `leads/export/route.ts:670` | Vi phạm bất biến nghiệp vụ (cấm lưu/lộ giá bán trong Lead CRM) | Chạy `containsMonetaryAmountText` trên mọi nhánh ghi ghi chú và ẩn/mask `initialNote` trước khi trả API & xuất Excel | Test nhập `"120 triệu"` vào ghi chú bị từ chối 400; Excel export không bao giờ chứa chuỗi giá |
| **ERR-14** | **P1** | Nghiệp vụ M02 | GA4 fallback lấy `activeUsers`/`pageViews` thay cho `sessions`, làm sai lệch so sánh kỳ trước | Khi cache GA4 live miss hoặc khi tính `prevSessionsTotal` ở M02 | `apps/api/src/modules/02-tracking-sync/google-ga4-sync.service.ts:116-126`, `m02-spec.service.ts:362-365,406,466,534` | So sánh `sessions` kỳ này với `activeUsers` kỳ trước → % tăng trưởng sai hoàn toàn | Đồng bộ và lưu riêng cột `sessions` từ GA4 Data API (hoặc đánh dấu `null` thay vì lấy `activeUsers`) | Đối chiếu số `sessions` kỳ này và kỳ trước trên M02 khớp số GA4 UI |
| **ERR-15** | **P1** | Nghiệp vụ M03 | Chức năng xuất bản bài viết lên WordPress là **100% giả lập (`SIMULATED_CMS`)** nhưng lại đánh dấu `status: 'published'` như thật | Bấm xuất bản bài SEO (`PATCH /api/v1/ads/articles/[id]` nhánh `publish_now`) hoặc chạy worker `SEO_SCHEDULED_PUBLISH` | `apps/api/src/modules/03-keywords-ads/service.ts:896-909, 940-972` | Nhân sự Marketing tưởng bài đã đăng lên website công ty trong khi thực tế chưa hề gửi request ra WordPress | Hoặc tích hợp WordPress REST API thật (Application Password trong Vault), hoặc gắn nhãn rõ `"Chưa tích hợp WordPress — chỉ xuất bản nháp nội bộ"` và không đánh dấu `published` giả | Nếu chưa tích hợp: UI hiển thị rõ "Chưa cấu hình WordPress"; nếu tích hợp: bài thực sự xuất hiện trên WordPress |
| **ERR-16** | **P1** | FE / Cache | Đổi dữ liệu ở Tab A không xóa cache GET (20s) ở Tab B qua `BroadcastChannel` | Mở 2 tab trình duyệt, sửa dữ liệu ở Tab A, quan sát các panel dùng `apiFetch` không có `skipCache: true` ở Tab B | `apps/web/src/core/http/data-sync-bus.ts:125-133`, `WorkspaceShell.tsx:214-216`, `SharedTeamFilesPanel.tsx:65-67` | Tab B hiển thị dữ liệu cũ tối đa 20 giây dù đã nhận tín hiệu đồng bộ | Gọi `invalidateApiCacheByDomains(msg.data.domains)` ngay khi nhận sự kiện `source: 'broadcast'` | Mở 2 tab, sửa dữ liệu Tab A → Tab B cập nhật ngay giá trị mới |
| **ERR-17** | **P1** | FE / Ổn định | `SectionErrorBoundary` bị kẹt khi chuyển trang khác và không ghi log lỗi | Gây lỗi render ở 1 module rồi bấm menu trái sang module khác | `apps/web/src/core/layout/WorkspaceShell.tsx:1211-1213`, `WorkspaceFaultIsolation.tsx:16-35` | Người dùng bị kẹt ở màn hình lỗi dù đã chuyển trang; dev không thấy log lỗi | Thêm `key={pathname}` vào `<SectionErrorBoundary>` và bổ sung `componentDidCatch` | Chuyển trang sau lỗi render tự động khôi phục giao diện mới |
| **ERR-18** | **P1** | FE / SSR | Nguy cơ lỗi Hydration SSR do dùng `new Date()` và `toLocaleString('vi-VN')` không cố định múi giờ `Asia/Ho_Chi_Minh` | Truy cập `/dashboard` trong khung giờ 00:00–06:59 VN khi server chạy múi giờ UTC | `apps/web/src/app/(workspace)/dashboard/page.tsx:567-585,636,1778`, `LeadsWorkspace.tsx:374`, `notifications/page.tsx:200` (+30 vị trí khác) | Lệch câu chào/ngày giữa server UTC và trình duyệt VN, gây cảnh báo hydration React | Tạo helper `core/format/date.ts` luôn ép `timeZone: 'Asia/Ho_Chi_Minh'` | Chạy server với `TZ=UTC`, mở trình duyệt `+07:00`, 0 cảnh báo hydration |
| **ERR-19** | **P1** | FE / M05 | `AiDesignWorkspace` thiếu `AbortController`/`reqSeqRef` khi polling 2.5s và không reload danh sách khi nhận sync | Chuyển nhanh giữa 2 dự án thiết kế trong lúc job AI đang chạy (`running`) | `apps/web/src/modules/05-ai-design/AiDesignWorkspace.tsx:193-195, 630-675, 737-746` | Response chậm của dự án cũ có thể ghi đè lên dự án mới chọn; tab khác không thấy dự án mới | Bổ sung `AbortController` + `reqSeqRef` tương tự M01–M04 và gọi reload trong `subscribeDataSync(['design'])` | Chuyển dự án nhanh khi mạng chậm không bị nhảy ngược dữ liệu |
| **ERR-20** | **P1** | FE / Dashboard | KPI "Chi phí Ads & Kênh" hiển thị `"0 Lead"` khi Google Ads chưa kết nối + mẫu số phễu chia cho L1 (gồm Spam) | Mở `/dashboard` khi chưa kết nối Google Ads và có Lead spam | `apps/web/src/app/(workspace)/dashboard/page.tsx:536-551, 837-839` | Gây hiểu nhầm chi phí Ads = 0 hoặc tỷ lệ phễu không cộng đủ 100% | Hiển thị `"Chưa kết nối"` (đồng nhất với M02/M04) khi `totalAdsSpend === null`; dùng mẫu số nhất quán (L2) cho phễu hợp lệ | Đối chiếu thẻ KPI & phễu Dashboard khớp với M02 và M04 |
| **ERR-21** | **P2** | BE / Bảo mật | Host Header Injection qua `x-forwarded-host` + tham số `skipCooldown: true` cho phép xả nhắc việc + `POST /api/v1/notifications` không giới hạn role | Gửi `PATCH /api/v1/leads/[id]` kèm `skipCooldown: true`, hoặc `POST /api/v1/notifications` bằng tài khoản nhân viên thường | `core/http/index.ts:67-79`, `middleware.ts:17-35`, `leads/[id]/route.ts:182`, `notifications/route.ts:26-55` | Nguy cơ thao túng redirect OAuth; spam thông báo tới toàn phòng ban/BOD | Ưu tiên domain cấu hình (`PUBLIC_WEBHOOK_BASE_URL`), xóa `skipCooldown`, giới hạn role gửi broadcast thông báo | Kiểm thử `skipCooldown: true` bị bỏ qua; nhân viên thường gọi broadcast bị 403 |
| **ERR-22** | **P2** | BE / Upload | Thiếu kiểm tra kích thước file trước `arrayBuffer()` ở `leads/export` (`POST`), không giới hạn số lượng file ở `leads/[id]/attachments`, thiếu kiểm tra magic bytes ở `reports/shared-files` | Gửi file lớn vào `POST /api/v1/leads/export` hoặc upload file HTML đổi đuôi `.pdf` vào `reports/shared-files` | `leads/export/route.ts:747-759`, `leads/[id]/attachments/route.ts:189-216`, `reports/shared-files/route.ts:163-184` | Nguy cơ tràn bộ nhớ (OOM) hoặc lưu tệp giả mạo | Chặn `file.size <= 10MB` trước khi đọc RAM, giới hạn tối đa 10 file/request, bổ sung magic-byte check cho `shared-files` | Test gửi file >10MB hoặc file giả đuôi bị từ chối 400 |
| **ERR-23** | **P2** | BE / Đồng thời | Double-click tạo Lead thủ công (`POST /api/v1/leads`) và Quick LED AI (`quickLedInstall` / `generateLedScreenContent`) chưa có idempotency/lock chống gửi lặp | Bấm đúp nút Lưu Lead thủ công hoặc nút tạo ảnh Quick LED AI | `01-leads/service.ts:906-960`, `05-ai-design/quick-led-studio.service.ts:479,682` | Tạo 2 Lead trùng nhau hoặc gọi 2 lượt Cloud AI tính phí gấp đôi | Hỗ trợ `Idempotency-Key` từ client + khóa ngắn hạn trên server | Gửi 2 request song song cùng key chỉ tạo 1 Lead / 1 lượt gọi AI |
| **ERR-24** | **P2** | BE / Workers | `admin/governance` hardcode trạng thái 5 worker `\|\| true` (luôn báo xanh) + thiếu lịch tự dọn bảng `userSession` | Xem tab Quản trị hệ thống (`/settings`) | `apps/api/src/app/api/v1/admin/governance/route.ts:299-325`, `apps/api/src/workers/index.ts:499-560` | Quản trị viên không biết worker bị chết; bảng `userSession` phình dần theo thời gian | Đọc đúng biến trạng thái thật + timestamp lần chạy cuối; đăng ký timer 24h cho `runSessionCleanupJob()` | Kiểm tra API governance trả `false` khi worker chưa bật; session hết hạn tự xóa |
| **ERR-25** | **P2** | DB / Sync | N+1 `campaign.upsert` thừa trên từng dòng metric Google Ads + GSC upsert tuần tự từng dòng; lệch ngày UTC vs `+07:00` ở M03 | Chạy đồng bộ Google Ads/GSC nhiều chiến dịch hoặc truy vấn M03 lúc 00:00–06:59 VN | `google-ads-sync.service.ts:375-405`, `google-gsc-sync.service.ts:298-355`, `03-keywords-ads/service.ts:88-89` | Đồng bộ trên Neon chậm (40–120s); M03 lệch 1 ngày vào sáng sớm | Tái dùng `campaignDbIdByExtId`, gộp batch upsert; đổi sang `getVietnamDateParts()` | Đo thời gian đồng bộ giảm >70%; kiểm tra mốc 01:00 VN khớp ngày |
| **ERR-26** | **P2** | Nghiệp vụ M01–M05 | (a) Sai key `gmail_lead_sync_config_v1` làm `freshness.lastSyncedAt` luôn `null`; (b) Import Excel Lead tự gán mặc định TP.HCM Quận 1 & sản phẩm đầu tiên; (c) Disconnected Ads vẫn báo `'CONNECTED'` & số `0` khi còn catalog cũ; (d) Định nghĩa `validAdLeads` khác nhau giữa M02/M03/M04 và `.docx` trộn 2 engine + ngày UTC; (e) Nhãn model `gpt-2.5-image` thực tế gọi `gpt-image-1` | Đọc code đối chiếu từng vị trí | `01-leads/service.ts:498`, `leads/export/route.ts:826-853`, `m02-spec.service.ts:1185`, `m03-spec.service.ts:108,903`, `seo-report.service.ts:207`, `m04-spec.service.ts:549,1190`, `docx-builder.ts:341-351`, `providers/index.ts:283-298` | Sai lệch số liệu giữa các màn hình & báo cáo xuất ra; gây hiểu nhầm về nguồn dữ liệu/model AI | Thống nhất key setting, bỏ default địa chỉ/sản phẩm giả, yêu cầu OAuth active mới báo `CONNECTED`, dùng chung 1 hàm `isPaidAdLeadRecord` và 1 engine báo cáo, sửa tên model hiển thị đúng thực tế | Đối chiếu số liệu cùng website + khoảng ngày trên M02, M03, M04 và file `.docx`/`.xlsx` khớp 100% |
| **ERR-27** | **P2** | FE / Hiệu năng & Mobile | 6 file workspace >1.800 dòng vẫn import tĩnh modal/tab phụ nặng; `subscribeDataSync` ở M01–M04 chưa debounce; 3 bảng bị `overflow-hidden` không cuộn ngang và 5 modal thiếu `max-h-[90vh] overflow-y-auto` | Mở trang trên mobile hoặc bật nhiều tab chỉnh sửa liên tiếp | `TrackingWorkspace.tsx:44`, `LeadsWorkspace.tsx:113,374`, `ReportsWorkspace.tsx:59`, `AiDesignWorkspace.tsx:75`, `EnterpriseGovernancePanel.tsx:395,482`, `profile/page.tsx:471`, `LeadRiskAndFraudModals.tsx:73`, `StudioProjectModals.tsx:142` | Tải JS ban đầu nặng, giật khi đồng bộ hàng loạt, bị cắt bảng/modal trên điện thoại | Dùng `next/dynamic` cho modal/tab phụ, debounce sync 250ms, thêm `overflow-x-auto` & `max-h-[90vh] overflow-y-auto` | Kiểm tra First Load JS sau `npm run build` và test trên viewport 375px |
| **ERR-28** | **P3** | Hệ thống / FE | CSP còn `'unsafe-inline' 'unsafe-eval'`; cookie `secure` chưa ép theo `NODE_ENV=production`; `flux_bfl`/`stability_ai` gửi payload kiểu OpenAI tới URL gốc; định dạng tiền tệ (`đ`/`₫`/`VND`) & toast chưa đồng nhất; thiếu cảnh báo ngoài (Slack/Telegram/Email) khi lỗi 5xx hoặc đầy ổ đĩa 5GB | Rà soát cấu hình và UI | `next.config.mjs:26`, `auth/login/route.ts:41-47`, `universal-cloud.provider.ts:43-48`, `core/format/money.ts` | Rủi ro vận hành dài hạn & trải nghiệm chưa đồng đều giữa các nhóm | Ép `secure: true` ở production, thống nhất `core/format/money.ts`, thêm cảnh báo dung lượng đĩa & lỗi 5xx | Kiểm tra header phản hồi và UI đồng nhất trên 5 module |

---

### C. TRẠNG THÁI TỪNG CHỨC NĂNG

| Nhóm / Chức năng | Trạng thái | Ghi chú thực tế |
|---|---|---|
| Đăng nhập, phiên làm việc, khóa tài khoản, CSRF | **Đã xác minh** | Hoạt động chặt chẽ (HttpOnly, revoke khi khóa/đổi mật khẩu, CSRF hằng thời gian). Cần vá `X-Forwarded-For` & ép `secure` production |
| M01 — Quản lý Lead, Pipeline, Chống trùng SĐT | **Lỗi (cần sửa P1)** | Luồng nhận Gmail, giữ Lead quay lại độc lập, không tự gộp SĐT đã đúng. Cần sửa L3 `pending_confirm`, chặn giá tiền trong ghi chú/Excel, IDOR `price-check-alerts`, double-click tạo Lead |
| M01 — Đồng bộ nền Gmail (Poller) | **Đã xác minh (có điều kiện)** | Chạy nền độc lập trên server luôn bật (Render/VPS); không tự chạy trên serverless (Vercel) nếu không bật Pub/Sub Push |
| M02 — Tracking GA4 / GSC / Chiến dịch | **Lỗi (cần sửa P1)** | Live GA4/GSC chạy tốt; cần sửa fallback `sessions` → `activeUsers` và trạng thái `'CONNECTED'` giả khi Ads ngắt kết nối |
| M02 — Webhook Website / GTM | **Chưa cấu hình (local)** | Đã có code fail-closed 503 an toàn; cần điền `WEBHOOK_SECRET` và `PUBLIC_WEBHOOK_BASE_URL` trên server thật |
| M03 — Từ khóa, GSC, Google Trends, Báo cáo AI SEO | **Đã xác minh (cần sửa P2)** | Báo cáo AI bám snapshot tốt, có kiểm định chống bịa số; cần đồng bộ nguồn snapshot với dashboard M03 và sửa fallback device |
| M03 — Xuất bản bài SEO lên WordPress | **Chưa hoàn thiện (Giả lập)** | Hiện chỉ là `SIMULATED_CMS` (0 HTTP call), nhưng lại báo `published` như thật |
| M04 — Tổng quan & Báo cáo (Excel/Word) | **Lỗi (cần sửa P1)** | Tách bạch cohort vs chốt trong kỳ tốt; cần vá CSV Formula Injection, đồng bộ `validAdLeads`, tối ưu `findMany` không giới hạn, lọc bỏ sandbox leads |
| M05 — Dựng phối cảnh LED cục bộ (`fast_composite`) | **Đã xác minh** | Homography 3x3 cục bộ hoạt động tốt, 0 chi phí AI, đã tách bạch rõ với Cloud AI |
| M05 — Sinh / chỉnh ảnh Cloud AI (Imagen/Gemini/OpenAI) | **Chưa kiểm chứng gọi thật** | Không gọi API tính phí trong đợt kiểm định này; cần sửa chống double-click Quick LED AI, phân quyền `design/asset-file`, và sửa tên model hiển thị |
| Sao lưu & Phục hồi dữ liệu (Backup/Restore) | **Lỗi nghiêm trọng (P0 trên PG)** | SQLite backup cục bộ có tạo file; PostgreSQL chỉ backup 13/26 bảng, chưa có restore thật, chưa có lưu trữ ngoài server (offsite) |
| Kiểm thử giao diện đa thiết bị (Desktop/Tablet/Mobile) | **Chưa kiểm chứng trên trình duyệt thật** | Chưa chạy được Playwright/Chrome trong môi trường này |
| Chịu tải 50 người dùng đồng thời | **Chưa kiểm chứng** | Chưa đo benchmark tải thực tế |

---

### D. CÁC ĐIỂM FE – BE – DB ĐANG KHÔNG THỐNG NHẤT

1. **SQLite vs PostgreSQL:** SQLite có 26 composite index nóng nhưng PostgreSQL (`prisma-postgres`) bị thiếu toàn bộ 26 index này.
2. **Backup API vs Thực tế:** API trả `restoreVerified: true` trên PostgreSQL dù chỉ xuất 13/26 bảng và chỉ kiểm tra `JSON.parse()`.
3. **L3 Spam (`pending_confirm`):** `01-leads/service.ts` ghi log "giữ ở L3", nhưng `contracts/common/index.ts` loại ngay khỏi L3 vì điều kiện `!lead.isSpam`.
4. **Key cấu hình Gmail Sync:** `01-leads/service.ts` đọc `gmail_lead_sync_config_v1` còn `gmail-sync.service.ts` lưu `gmail_lead_sync_config`.
5. **Định nghĩa `validAdLeads` & CPL:** M02 & M04 tổng dùng `isPaidAdLeadRecord` (L2), M03 & M04 theo website dùng `normalizeMarketingChannelDisplay`, còn `contracts` định nghĩa CPL dùng L3.
6. **Ẩn danh vai trò `DESIGNER`:** M01 cho `DESIGNER` thấy đầy đủ SĐT/tên khách, còn M04 lại ẩn danh `DESIGNER`.
7. **Trạng thái "Chưa kết nối" Ads:** Dashboard hiện `"0 Lead"` ở ô chi phí Ads, M04 hiện `"Chưa tách riêng"`, M02 hiện `"Chưa kết nối"` (nhưng đôi khi vẫn báo `'CONNECTED'` nếu còn catalog cũ).
8. **Tên model AI trên UI vs API:** UI hiện `gpt-2.5-image` nhưng BE gọi `gpt-image-1`; UI hiện `gemini-3.5-flash-lite` có inpainting nhưng BE coi đây là model text-only.
9. **Định dạng tiền tệ & ngày giờ:** `core/format/money.ts` có sẵn nhưng 0 file dùng; các màn hình hiển thị lẫn lộn `đ`, `₫`, `VND`, `YYYY-MM-DD` và `dd/MM/yyyy`; nhiều chỗ thiếu `timeZone: 'Asia/Ho_Chi_Minh'`.
10. **Giám sát Worker:** Màn hình Governance luôn báo 5 worker đang chạy (`|| true`) bất kể thực tế.

---

### E. KẾ HOẠCH SỬA THEO THỨ TỰ ƯU TIÊN (CHIA TASK NHỎ)

#### Đợt 1 — Bắt buộc trước khi đưa lên Staging / Pilot nội bộ (P0 + Bảo mật P1)
- **Task 1.1 (DB — P0):** Đồng bộ 26 composite index sang `prisma-postgres/models/*.prisma` + tạo migration bổ sung + thêm `directUrl` và bọc transaction/advisory lock cho `migrate-deploy.js`.
  - *Phụ thuộc:* Không. *Hoàn thành khi:* `migrate:deploy` chạy sạch trên PostgreSQL, có đủ 26 index, CI parity PASS.
- **Task 1.2 (Backup — P0):** Thay backup JSON 13 bảng trên PostgreSQL bằng `pg_dump` đủ 26 bảng (hoặc Neon PITR + offsite S3/R2), chỉ trả `restoreVerified: true` khi restore thử DB tạm thành công.
  - *Phụ thuộc:* Quyết định chọn SQLite hay Neon PostgreSQL cho production. *Hoàn thành khi:* Restore thử nghiệm thành công 26/26 bảng.
- **Task 1.3 (Bảo mật RBAC/IDOR — P1):** Vá 4 lỗ hổng: (a) IDOR `leads/price-check-alerts`, (b) vượt quyền `design/asset-file` với `leads/` & `quote_doc`, (c) phân quyền chi tiết `workers/[jobCode]/run`, (d) xóa `skipCooldown` ở `leads/[id]` & giới hạn role `POST /api/v1/notifications`.
  - *Phụ thuộc:* Không. *Hoàn thành khi:* Có regression test xác nhận 403/400 cho từng kịch bản tấn công.
- **Task 1.4 (Bảo mật Rate Limit, CSV & Upload — P1/P2):** Vá `getClientIp` (chống giả `X-Forwarded-For`), gắn `enforceMutationRateLimit` cho 26 route ghi, thêm `sanitizeForFormulaInjection` vào `escapeCsvCell`, thêm giới hạn size/count/magic-bytes cho 3 route upload.
  - *Phụ thuộc:* Không. *Hoàn thành khi:* `run-v2-audit.mjs` báo `0` route ghi thiếu rate limit; unit test CSV & upload PASS.

#### Đợt 2 — Sửa sai lệch nghiệp vụ & ổn định FE (Trước khi mở rộng cho công ty)
- **Task 2.1 (M01 — P1):** Chốt định nghĩa L3 `pending_confirm`, chặn `containsMonetaryAmountText` trên mọi ghi chú Lead & mask `initialNote`/Excel, sửa key `gmail_lead_sync_config`, bỏ tự điền Quận 1/sản phẩm giả khi import Excel, thêm idempotency cho `POST /api/v1/leads`.
  - *Phụ thuộc:* Xác nhận BA về quy tắc L3 `pending_confirm`. *Hoàn thành khi:* Unit test M01 & export Excel PASS.
- **Task 2.2 (M02/M03/M04 — P1):** Lưu cột `sessions` thật cho GA4 fallback; gắn nhãn rõ/tắt `published` giả cho WordPress `SIMULATED_CMS`; thống nhất hàm `isPaidAdLeadRecord` & trạng thái `Chưa kết nối`; thêm `isSandbox` để `simulate_webhook` không làm bẩn báo cáo; tách `findMany` nặng ở M04 sang `groupBy`/`aggregate`.
  - *Phụ thuộc:* Không. *Hoàn thành khi:* Đối chiếu số liệu M02–M03–M04 khớp cùng bộ lọc; `simulate_webhook` không làm tăng Lead thật.
- **Task 2.3 (FE — P1/P2):** Xóa cache `BroadcastChannel` trong `data-sync-bus.ts`; thêm `key={pathname}` + `componentDidCatch` cho `SectionErrorBoundary`; chuẩn hóa `core/format/date.ts` (`Asia/Ho_Chi_Minh`) & `core/format/money.ts`; thêm `AbortController`/`reqSeqRef` cho M05; sửa KPI Ads & phễu Dashboard; thêm `overflow-x-auto` và `max-h-[90vh]` cho bảng/modal mobile.
  - *Phụ thuộc:* Task 2.2. *Hoàn thành khi:* 0 lỗi hydration ở `TZ=UTC`, 2 tab đồng bộ tức thì, bảng/modal không tràn ở 375px.
- **Task 2.4 (Workers & M05 — P2):** Bỏ hardcode `|| true` ở `admin/governance`, thêm timer dọn `userSession` 24h, chuyển `durable-lease` sang atomic SQL, thêm chống double-click cho Quick LED AI & sửa tên model hiển thị đúng thực tế.
  - *Phụ thuộc:* Task 1.1. *Hoàn thành khi:* Test tranh chấp lease chỉ cho 1 job chạy; governance phản ánh đúng trạng thái thật.

#### Đợt 3 — Nghiệm thu Production & Tải 50 người dùng
- **Task 3.1:** Dừng dev server, chạy `NODE_ENV=production npm run build` và khởi động `npm start` kiểm chứng toàn bộ route.
- **Task 3.2:** Cài `@playwright/test` ở môi trường test, chạy kiểm thử trình duyệt thật trên Desktop (1440px), Tablet (768px), Mobile (375px) cho Dashboard + M01–M05.
- **Task 3.3:** Chạy kiểm thử tải mô phỏng 50 thành viên (ví dụ 15–25 người hoạt động đồng thời) trên môi trường staging giống thật (cùng loại DB), đo p50/p95 và tỷ lệ lỗi trước khi ký duyệt go-live.

---

### F. TÓM TẮT DỄ HIỂU DÀNH CHO BẠN

#### 1. Hệ thống hiện đang dùng được những gì?
- **Khung cốt lõi vững:** Đăng nhập, phân quyền 8 vai trò, khóa tài khoản, chống CSRF, lưu trữ bí mật mã hóa, tự động đồng bộ Lead từ Gmail, chống gộp nhầm khách quay lại, đối soát dữ liệu GA4 & Search Console, báo cáo tổng hợp xuất Word/Excel thật, và công cụ dựng phối cảnh màn hình LED cục bộ (`fast_composite`) đều đã chạy tốt với dữ liệu thật và vượt qua 223/223 bài test tự động.

#### 2. Những gì đang hiển thị nhưng CHƯA hoạt động thật?
1. **Xuất bản bài SEO lên WordPress (M03):** Hiện chỉ là mã giả lập (`SIMULATED_CMS`), không hề đăng bài lên website thật nhưng vẫn báo "Đã xuất bản".
2. **Trạng thái 5 tiến trình chạy nền trong màn hình Quản trị (`/settings`):** Đang bị viết cứng luôn báo màu xanh (`Đang chạy`) dù thực tế tiến trình có bị dừng hay chưa.
3. **Thông báo "Đã kiểm chứng phục hồi" khi Backup trên PostgreSQL:** Thực tế chỉ sao lưu 13/26 bảng và chưa hề phục hồi thử.
4. **Một số tên model AI trên giao diện M05:** Hiển thị `gpt-2.5-image` (thực tế gọi `gpt-image-1`) và `gemini-3.5-flash-lite` (không hỗ trợ sửa ảnh).
5. **Webhook Website/GTM và Gmail Push:** Đã có sẵn mã nguồn nhưng chưa điền khóa cấu hình kết nối thực tế.

#### 3. Rủi ro lớn nhất khi đưa lên server cho 50 người dùng?
1. **Mất dữ liệu & sập hiệu năng nếu lên PostgreSQL/Neon ngay:** Thiếu 26 index quan trọng + backup PostgreSQL thiếu một nửa số bảng + backup đang lưu chung 1 ổ đĩa 5GB (nếu hỏng đĩa là mất sạch cả DB lẫn backup).
2. **Lộ dữ liệu nội bộ giữa các nhân viên:** Nhân viên Sales/Designer có thể tải chéo ảnh dò giá hoặc tài liệu báo giá nếu biết đường dẫn API; nhân viên Ads có thể kích hoạt nhầm tiến trình xuất bản SEO/hệ thống.
3. **Chưa biết hệ thống chịu được 50 người dùng cùng lúc hay không:** Nếu chạy SQLite trên 1 máy chủ nhỏ với 50 nhân viên cùng bấm lưu Lead, tải báo cáo nặng (quét toàn bộ bảng không giới hạn) và tải ảnh 100MB, nguy cơ nghẽn/chậm rất cao vì chưa được đo tải thực tế.

#### 4. Cần sửa gì trước khi công ty sử dụng?
- **Bắt buộc làm ngay (Đợt 1):** Vá 4 lỗ hổng phân quyền/IDOR (`ERR-03` đến `ERR-05`, `ERR-21`), vá rate limit & CSV injection (`ERR-06`, `ERR-07`), hoàn thiện backup có lưu ngoài server & bổ sung đủ 26 index nếu dùng PostgreSQL (`ERR-01`, `ERR-02`).
- **Nên làm trước khi mở cho toàn công ty (Đợt 2):** Sửa các chỗ hiển thị sai/giả (WordPress `SIMULATED_CMS`, GA4 `sessions`, lọc giá tiền trong ghi chú, nút test webhook không làm bẩn số thật, lỗi kẹt màn hình/lệch múi giờ trên Dashboard).
- **Nghiệm thu cuối (Đợt 3):** Chạy production build, kiểm tra trực tiếp trên trình duyệt thật (máy tính + điện thoại) và chạy thử tải cho quy mô 50 người.

#### 5. Bạn cần cung cấp thêm cấu hình hoặc quyết định nào?
1. **Quyết định hạ tầng Database:** Công ty sẽ chạy **PostgreSQL (Neon)** hay **SQLite trên Render Persistent Disk** cho giai đoạn đầu? *(Khuyến nghị: với 50 thành viên dùng đồng thời, nên dùng PostgreSQL Managed/Neon sau khi vá ERR-01 & ERR-02, kèm lưu file upload/backup lên Cloudflare R2 hoặc AWS S3 thay vì ổ đĩa 5GB).*
2. **Quyết định nghiệp vụ WordPress (M03):** Có cần kết nối đăng bài thật lên WordPress công ty không? Nếu có, cần cung cấp URL website + Application Password. Nếu chưa, nên ẩn nút "Xuất bản" thật và đổi nhãn thành "Chốt bài nội bộ".
3. **Chốt quy tắc L3 cho Spam `pending_confirm` (M01):** Lead nghi spam chờ xác nhận thì **có tính vào L3** hay **loại luôn khỏi L3**?
4. **Cấu hình môi trường production thật:** Tên miền chính thức (`PUBLIC_WEBHOOK_BASE_URL`), tài khoản `ADMIN_BOOTSTRAP_EMAIL`, `GEMINI_API_KEY` (nếu dùng AI thật), `GOOGLE_CLIENT_ID`/`SECRET` đã duyệt OAuth production, và kênh nhận cảnh báo sự cố (Slack/Telegram/Email).

---

## PHẦN 5: CẬP NHẬT KẾT QUẢ TRIỂN KHAI ĐỢT 1 – ĐỢT 2 – ĐỢT 3 (28/11/2026)

### 5.1 Đợt 1 — P0 PostgreSQL/Backup & P1 Bảo mật (ĐÃ HOÀN TẤT & NGHIỆM THU)
- **ERR-01 (Backup PG 26/26 bảng):** Nâng cấp `settings/backup/route.ts` lên `toantrung-pg-logical-snapshot-v2` (xuất đủ 26 bảng trong transaction, bỏ cờ giả `restoreVerified: true`) và cập nhật `scripts/restore-postgres.ps1` hỗ trợ Neon/SSL URL.
- **ERR-02 & ERR-08 (26 PG Indexes & Migration an toàn):** Đồng bộ đủ 26/26 composite `@@index` sang `prisma-postgres/models/*.prisma`, tạo migration bổ sung `20261128000000_0002_postgres_hot_composite_indexes/migration.sql`, thêm `DIRECT_URL` + `pg_advisory_lock` + `$transaction` cho `migrate-deploy.js`.
- **ERR-03, ERR-04, ERR-05, ERR-21 (RBAC/IDOR):** Vá IDOR `leads/price-check-alerts`, chặn đọc `quote_doc`/ngoài phạm vi `leads/` qua `design/asset-file`, phân quyền chi tiết `WORKER_JOB_ALLOWED_ROLES` cho `workers/[jobCode]/run`, bỏ `skipCooldown: true` ở `leads/[id]`, giới hạn role phát hành thông báo phòng ban.
- **ERR-06, ERR-07, ERR-22 (CSV, IP Spoof, Rate Limit & Upload):** Vá CSV Formula Injection (`escapeCsvCell`), chống giả mạo `X-Forwarded-For` trong `getClientIp`, gắn `enforceMutationRateLimit` cho toàn bộ 26/26 mutating routes (`mutatingRoutesWithoutRateLimitCount: 26 → 0`), kiểm tra giới hạn file/magic bytes cho 3 route upload.

### 5.2 Đợt 2 — Nghiệp vụ M01–M05 theo 4 quyết định đã chốt & Ổn định FE (ĐÃ HOÀN TẤT & NGHIỆM THU)
- **M01 (Spam không loại, vẫn hiển thị):** Cập nhật `isL3Effective` & `getL3PrismaWhere` giữ `pending_confirm` trong L3; chặn giá tiền trên mọi ghi chú Lead & che ở danh sách/Excel; sửa key `gmail_lead_sync_config`; bỏ tự bịa Quận 1/sản phẩm khi import Excel; chống double-click tạo Lead.
- **M02–M04 (Bỏ đăng bài thật WordPress & Đồng bộ số liệu):** Bỏ `SIMULATED_CMS`, chuyển sang chốt bài nội bộ (`INTERNAL_FINALIZED`, `publishedUrl: null`); dừng thay thế `activeUsers` cho GA4 `sessions`; không báo `'CONNECTED'` giả khi Ads ngắt kết nối; tối ưu N+1 sync Ads & múi giờ `Asia/Ho_Chi_Minh`; thống nhất `validAdLeads`; khóa `simulate_webhook` ở production, bỏ hardcode `|| true` worker và thêm lịch dọn `userSession` 24h.
- **M05 (Linh động API chính hãng & bên thứ 3):** Chuẩn hóa model (`gpt-image-1`, bỏ nhãn `gemini-3.5-flash-lite` inpainting sai); hỗ trợ định tuyến 2 chế độ (chính hãng Google/OpenAI/BFL Flux `x-key`/Stability `multipart` + mọi gateway bên thứ 3 tương thích OpenAI qua `baseUrl` tùy chỉnh có chống SSRF IPv6); chống double-click Quick LED AI.
- **FE:** Xóa cache cross-tab `BroadcastChannel`, thêm `key={pathname}` & `componentDidCatch` cho `SectionErrorBoundary`, tạo `core/format/date.ts` cố định `Asia/Ho_Chi_Minh`, thêm `AbortController`/`reqSeqRef` cho M05, sửa KPI Ads Dashboard hiển thị `"Chưa kết nối"` & phễu theo `validLeadsL2`, thêm `overflow-x-auto` & `max-h-[90vh]` cho mobile.

### 5.3 Đợt 3 — Production Build, Runtime & Benchmark (ĐÃ HOÀN TẤT)
- **`NODE_ENV=production npm run build`:** **PASS (`exit 0`)** — 72 routes (14 trang tĩnh + 58 API routes), Middleware `27.1 kB`, First Load JS cao nhất `/leads` (`192 kB`), `/design` (`175 kB`), `/reports` (`174 kB`), `/dashboard` (`170 kB`), `/tracking` (`170 kB`).
- **Bộ lệnh kiểm chứng tổng thể (sau Đợt 1 + Đợt 2 + Đợt 3):**
  - `run-v2-audit.mjs`: **PASS** (`explicitAnyCount=0`, `routesMissingAuthCheckCount=0`, `mutatingRoutesWithoutRateLimitCount=0`, `parityIssueCount=0`, 6/6 nhánh sạch)
  - `npm run typecheck`: **PASS** (4/4 workspaces)
  - `npm run lint -- --quiet`: **PASS** (0 errors)
  - `npm run check:docs`: **PASS** (37 Markdown, 102 link, 25 JSON, 5 task)
  - `npm run test:tooling`: **36/36 PASS** (3 skip symlink Windows)
  - `npm run test:core`: **134/134 PASS**
  - `npm run test:modules`: **64/64 PASS**
- **Benchmark Production cục bộ (25 luồng đồng thời × 10s, Windows i7-1185G7 8 cores / 15.73 GB RAM, SQLite cục bộ, chỉ đọc):**
  - Thời gian khởi động `npm start`: **519.9 ms**; `/api/v1/health` trả `200 OK` (`dbLatencyMs: 2ms`).
  - Tổng: **12,379 requests** (**1,236.4 req/s**), `p50 = 14.71 ms`, `p95 = 46.63 ms`, `p99 = 65.89 ms`, tỷ lệ lỗi 5xx/kết nối = **0.00%**.
- **Hạng mục còn lại cần thực hiện trên môi trường Staging PostgreSQL thật (ghi nhận trung thực):**
  1. Cài `@playwright/test` và chạy E2E trình duyệt thật (Desktop/Tablet/Mobile) cho các luồng đăng nhập + CRUD.
  2. Chạy bài đo tải có xác thực (đọc/ghi báo cáo nặng) trực tiếp trên **Neon PostgreSQL staging** với kết nối `-pooler` + `DIRECT_URL` trước khi mở rộng toàn bộ 50 thành viên.
  3. Cấu hình backup offsite (Cloudflare R2/S3 hoặc Neon PITR) và kênh cảnh báo sự cố (Slack/Telegram/Email).
