# ADR-003: Kiểm soát lỗ hổng thư viện runtime (`next`, `postcss`, `zod`)

- **Trạng thái:** đã chốt (biện pháp giảm thiểu trên nhánh `refactor/weakness-cleanup`).
- **Ngày & nguồn:** 2026-11-28 (Tech Lead & Kỹ sư Hệ thống, từ đợt rà `npm audit --omit=dev`).

## Bối cảnh & Ràng buộc
Kết quả `npm audit --omit=dev` trên `ToanTrungMar_V2_Independent` ghi nhận 3 nhóm cảnh báo ở dependencies runtime:
1. `next` (`14.2.35`, mức **critical**): các advisory Image Optimizer / Server Actions / RSC trong nhánh 14.x trở xuống; bản vá triệt để thuộc nhánh `next@16.x` (breaking change với React 18 và App Router config hiện tại).
2. `postcss` (`8.5.2`, mức **high**): phụ thuộc gián tiếp thông qua `next@14.2.35`.
3. `zod` (`3.24.2`, mức **high**, GHSA-mrhx-c7xc-m3w5): có thể tiêu tốn bộ nhớ khi parse collection quá lớn không giới hạn; bản vá chính thức thuộc `zod@4.x` (breaking change).

Hệ thống đang phục vụ nội bộ qua đăng nhập cookie `HttpOnly` + middleware bảo vệ toàn bộ route nghiệp vụ, nên việc nâng cấp major (`next@16`, `zod@4`) không nằm trong đợt dọn kỹ thuật để tránh rủi ro phá vỡ cấu trúc build/route trước pilot.

## Lựa chọn đã chốt & Lý do
1. **Giữ `next@14.2.35` (bản vá cuối cùng của nhánh `next@14.x`):**
   - Kiểm chứng qua `npm view "next@14" version`: `14.2.35` đã là bản mới nhất trong dòng 14.x.
   - Đã tắt Next Image Optimizer (`images: { unoptimized: true }` trong `apps/web/next.config.mjs`) và toàn bộ route nghiệp vụ đều yêu cầu xác thực session hoặc `WEBHOOK_SECRET`.
2. **Giữ `zod@3.24.2` và chặn đầu vào không giới hạn:**
   - Bổ sung `.max(...)` cho toàn bộ các schema `z.array(...)` còn bỏ ngỏ trong `packages/contracts/src/` (`01-leads`, `02-tracking-sync`, `05-ai-design`).
   - Kết hợp giới hạn tải tệp (`APP_CONFIG.maxLogoSizeBytes`, `maxHeroSizeBytes`, `maxAttachmentSizeBytes`) và rate limit cho mutation route.
3. **Lộ trình nâng cấp major:** mở task riêng cho nâng cấp `next@15+/react@19` và `zod@4.x` kèm kiểm thử E2E đầy đủ sau giai đoạn pilot.

## Ảnh hưởng & Kiểm tra
- Không thay đổi breaking contract giữa FE–BE.
- Xác minh lại bằng `npm run typecheck`, `npm test` và `npm run build`.
