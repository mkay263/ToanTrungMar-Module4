import { BulkLeadActionSchema } from '@toantrung/contracts';
import { enforceMutationRateLimit, jsonError, jsonSuccess } from '../../../../../core/http';
import { requirePermissionSession } from '../../../../../core/permissions';
import {
  bulkReassignLeads,
  bulkTransitionLeadsPipeline,
} from '../../../../../modules/01-leads/service';

export async function POST(req: Request) {
  let raw: Record<string, unknown>;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonError('INVALID_JSON', 'Dữ liệu thao tác hàng loạt phải là đối tượng JSON.', 400);
    }
    raw = body as Record<string, unknown>;
  } catch {
    return jsonError('INVALID_JSON', 'Dữ liệu gửi lên không đúng định dạng JSON.', 400);
  }

  const action = String(raw.action || '');
  const requiredPermission =
    action === 'reassign_sales' ? 'LEAD_REASSIGN' : 'LEAD_UPDATE_PIPELINE';

  const auth = await requirePermissionSession(req, requiredPermission);
  if (!auth.ok) return auth.response;

  const limited = enforceMutationRateLimit(req, 'leads_bulk_post', auth.user.id, 15, 60_000);
  if (limited) return limited;

  const parsed = BulkLeadActionSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message || 'Dữ liệu thao tác hàng loạt không hợp lệ.',
      400,
      parsed.error.flatten(),
    );
  }

  try {
    if (parsed.data.action === 'reassign_sales') {
      const result = await bulkReassignLeads(auth.user, parsed.data);
      return jsonSuccess(result, 200);
    }
    const result = await bulkTransitionLeadsPipeline(auth.user, parsed.data);
    return jsonSuccess(result, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể thực hiện thao tác hàng loạt.';
    const status = message.includes('không có quyền') || message.includes('phạm vi') ? 403 : 400;
    return jsonError('BULK_LEAD_ACTION_FAILED', message, status);
  }
}
