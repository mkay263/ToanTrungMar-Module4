# Toàn Trung V2 — Hệ thống nội bộ Marketing và Kinh doanh

Monorepo Next.js + Prisma. Toàn bộ Core (đăng nhập, phân quyền 8 vai trò BA, tài khoản, hồ sơ, thông báo, cài đặt thương hiệu) và **5 module nghiệp vụ (`01-leads` → `05-ai-design`)** đã được triển khai hoàn chỉnh theo đặc tả BA.

## Chạy nhanh (Local Dev trên máy mới)

```bash
npm install
npm run db:generate
npm run db:push
npm run db:seed:demo     # Tạo 8 vai trò BA, 25 sản phẩm, 9 tài khoản demo & dữ liệu mẫu
npm run dev              # http://localhost:3000
```

> **Tài khoản demo mặc định (chỉ Local Dev):** `admin@toantrung.vn` / `ToanTrung@2026` (hoặc `sales@toantrung.vn`, `marketing@toantrung.vn`, `designer@toantrung.vn`, `ads@toantrung.vn`, `mkt.lead@toantrung.vn`, `sales.lead@toantrung.vn`, `bod@toantrung.vn`).
>
> **Lưu ý về `npm run db:seed` vs `npm run db:seed:demo`:**
> - `npm run db:seed` (mặc định `catalog-only`) chỉ nạp 8 vai trò BA & 25 sản phẩm, **không tạo tài khoản** để tránh lọt tài khoản mẫu lên production.
> - Nếu chạy máy mới để dev/test, dùng `npm run db:seed:demo`.
> - Nếu triển khai thật (production/staging với PostgreSQL/Neon), chạy `npm run release:migrate` rồi tạo tài khoản Admin thật bằng `npm run db:provision:admin`.
> - Nếu tạo file `.env` từ `.env.example`, chỉ cần 1 file `.env` ở thư mục gốc repo (hệ thống tự đồng bộ sang `apps/web` và `packages/database`). Khi dùng `npm run db:seed:demo` ở local, đảm bảo `SKIP_SEED_ACCOUNTS="false"`.

## Kiểm thử & Governance

```bash
npm test                                  # Chạy toàn bộ bộ test lõi (test:core)
npm run typecheck                         # Kiểm tra kiểu TypeScript cả 4 workspace
npm run check:docs                        # Kiểm tra link Markdown, UTF-8, JSON
npm run check:scope -- --module 01-leads  # Kiểm tra phạm vi sửa đổi theo module
```


## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `apps/web` | Giao diện (route + Core UI + 5 module) |
| `apps/api` | Backend (auth, quyền, Core, 5 module) |
| `packages/database` | Prisma schema, một DB chung |
| `packages/contracts` | DTO/schema dùng chung FE–BE |
| `tests` | E2E và fixture theo module; test công cụ |
| `scripts` | Công cụ kiểm tra tài liệu, phạm vi, tạo ngữ cảnh AI |
| `docs` | Tài liệu (bên dưới) |

## Tài liệu — đọc theo nhu cầu

| Cần gì | File |
| --- | --- |
| **Quy tắc bắt buộc cho người và AI** | [AGENTS.md](AGENTS.md) |
| Bối cảnh ngắn cho AI | [AI_CONTEXT.md](AI_CONTEXT.md) |
| Nhóm nào code ở thư mục nào | [docs/MODULE_MAP.md](docs/MODULE_MAP.md) |
| Nghiệp vụ 5 module | [01-leads](docs/modules/01-leads.md) · [02-tracking-sync](docs/modules/02-tracking-sync.md) · [03-keywords-ads](docs/modules/03-keywords-ads.md) · [04-reports](docs/modules/04-reports.md) · [05-ai-design](docs/modules/05-ai-design.md) |
| Trạng thái hiện tại từng module | `docs/handoffs/<module>.md` |
| Lệnh, Git, task, bàn giao, nghiệm thu | [docs/QUY_TRINH.md](docs/QUY_TRINH.md) |
| Phạm vi dự án, nguồn BA, kiến trúc | [docs/PROJECT.md](docs/PROJECT.md) |
| Ma trận quyền 8 vai trò + đăng nhập | [docs/PERMISSIONS.md](docs/PERMISSIONS.md) |
| Quy ước API/contract giữa nhóm | [docs/API_CONTRACTS.md](docs/API_CONTRACTS.md) |
| An toàn dữ liệu | [docs/DATA_SAFETY.md](docs/DATA_SAFETY.md) |
| Giao diện/thương hiệu | [docs/UI_GUIDELINES.md](docs/UI_GUIDELINES.md) *(gói design brief lưu cục bộ ngoài Git)* |
| Database (ERD, từ điển, owner bảng) | [docs/database/README.md](docs/database/README.md) |
| Việc chưa chốt với BA | [docs/decisions/OPEN_QUESTIONS.md](docs/decisions/OPEN_QUESTIONS.md) |
| Báo cáo & tài liệu BA gốc | Lưu cục bộ ngoài Git (`TOAN_TRUNG_TAI_LIEU_VA_BAO_CAO_LOCAL/`) & Kho dữ liệu chung trên CRM |
