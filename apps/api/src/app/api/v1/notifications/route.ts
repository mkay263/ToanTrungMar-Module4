import { MarkNotificationReadSchema, type RoleCode } from '@toantrung/contracts';
import { enforceMutationRateLimit, jsonError, jsonSuccess } from '../../../../core/http';
import { requireAuthenticatedSession } from '../../../../core/permissions';
import {
  createDispatchNotification,
  listUserNotifications,
  markNotificationsRead,
} from '../../../../core/notifications/service';

const BROADCAST_DISPATCH_ROLES: readonly RoleCode[] = ['ADMIN', 'BOD', 'MKT_LEAD', 'SALES_LEAD'];

export async function GET(req: Request) {
  const auth = await requireAuthenticatedSession(req, { requireCsrf: false });
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  if (url.searchParams.get('countOnly') === '1') {
    const unreadCount = await (
      await import('../../../../core/notifications/service')
    ).countUnreadNotificationsFast(auth.user.id, auth.user.roleCode);
    return jsonSuccess({ items: [], unreadCount, reports: [] });
  }
  const summaryOnly = url.searchParams.get('summary') === '1';
  const result = await listUserNotifications(auth.user.id, auth.user.roleCode, { summaryOnly });
  return jsonSuccess(result);
}

export async function POST(req: Request) {
  const auth = await requireAuthenticatedSession(req);
  if (!auth.ok) return auth.response;

  const limited = enforceMutationRateLimit(req, 'notifications_post', auth.user.id);
  if (limited) return limited;

  if (!BROADCAST_DISPATCH_ROLES.includes(auth.user.roleCode)) {
    return jsonError(
      'FORBIDDEN_PERMISSION',
      'Chỉ Quản trị viên, Ban Giám đốc hoặc Trưởng nhóm (MKT_LEAD/SALES_LEAD) mới có quyền phát hành thông báo phòng ban.',
      403,
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    summary?: string;
    category?: string;
    actionLabel?: string;
    actionUrl?: string;
    contentHtml?: string;
    targetDepartments?: string[];
  };

  const title = String(body.title || 'Báo cáo mới đã được phát hành').trim().slice(0, 200);
  const summary = String(
    body.summary || 'Báo cáo mới đã được gửi thành công đến Phòng ban / Toàn hệ thống.',
  )
    .trim()
    .slice(0, 600);
  const category = String(body.category || 'Báo cáo & Điều hành').trim().slice(0, 80);
  const actionLabel = String(body.actionLabel || 'Xem báo cáo').trim().slice(0, 80);
  const actionUrl = String(body.actionUrl || '/reports').trim().slice(0, 300);
  const contentHtml =
    typeof body.contentHtml === 'string' ? body.contentHtml.slice(0, 100_000) : undefined;

  const result = await createDispatchNotification(auth.user.id, auth.user.roleCode, {
    title,
    summary,
    category,
    actionLabel,
    actionUrl,
    contentHtml,
    targetDepartments: Array.isArray(body.targetDepartments)
      ? body.targetDepartments.slice(0, 10)
      : undefined,
    authorName: auth.user.fullName,
    authorRole: auth.user.roleName,
  });

  return jsonSuccess(result, 201);
}

export async function PATCH(req: Request) {
  const auth = await requireAuthenticatedSession(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, 'notifications_patch', auth.user.id);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError('INVALID_JSON', 'Dữ liệu yêu cầu không hợp lệ.', 400);
  }

  const parsed = MarkNotificationReadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('VALIDATION_ERROR', 'Tham số cập nhật thông báo không hợp lệ.', 400);
  }

  const result = await markNotificationsRead(auth.user.id, auth.user.roleCode, parsed.data);
  return jsonSuccess(result);
}
