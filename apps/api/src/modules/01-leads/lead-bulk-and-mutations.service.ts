import { prisma, transitionLeadWithVersion } from '@toantrung/database';
import {
  PIPELINE_STATUS_LABELS,
  containsMonetaryAmountText,
  type BulkLeadActionResultDto,
  type BulkReassignLeadsDto,
  type BulkTransitionPipelineDto,
  type CreatePrivateQuoteVersionDto,
  type MarkLeadSpamDto,
  type PipelineStatus,
  type ReassignLeadDto,
  type SessionUserDto,
} from '@toantrung/contracts';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import { recordAuditLog } from '../../core/audit';
import { upsertActionableNotification } from '../../core/notifications/service';
import {
  assertLeadMutationScope,
  canViewPrivateQuoteFinancials,
} from './lead-catalog-and-helpers';
import { MONETARY_NOTE_FORBIDDEN_MSG, transitionLeadPipeline } from './service';

export async function reassignLeadSales(
  actor: SessionUserDto,
  leadId: number,
  input: ReassignLeadDto,
) {
  const existing = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!existing) throw new Error('Không tìm thấy hồ sơ Lead.');
  assertLeadMutationScope(actor, existing);

  const targetSales = await prisma.user.findFirst({
    where: {
      id: input.toSalesId,
      isActive: true,
      deletedAt: null,
      role: { roleCode: { in: ['SALES', 'SALES_LEAD'] } },
    },
    include: {
      assignedLeads: {
        where: {
          isSpam: false,
          pipelineStatus: { in: ['new_lead', 'quoting', 'quote_sent'] },
        },
        select: { id: true },
      },
    },
  });

  if (!targetSales) {
    throw new Error('Nhân viên kinh doanh nhận bàn giao không tồn tại hoặc đã khóa.');
  }

  // UC02 5.2: Khi lý do là "Bận", kiểm tra lại điều kiện trực tuyến và tải việc ngay lúc xác nhận
  if (input.reasonCategory === 'Bận') {
    if (!targetSales.isOnline || !targetSales.isReceivingLeads) {
      throw new Error(
        'Khi lý do chuyển là "Bận", người nhận bắt buộc phải đang trực tuyến và bật công tắc Đang nhận Lead (UC02 5.2).',
      );
    }
    const senderActiveCount = await prisma.lead.count({
      where: {
        assignedSalesId: existing.assignedSalesId ?? actor.id,
        isSpam: false,
        pipelineStatus: { in: ['new_lead', 'quoting', 'quote_sent'] },
      },
    });
    if (targetSales.assignedLeads.length >= senderActiveCount) {
      throw new Error(
        `Người nhận hiện đang xử lý ${targetSales.assignedLeads.length} Lead (không ít hơn người chuyển: ${senderActiveCount} Lead). Không thỏa điều kiện chuyển do "Bận" (UC02 5.2).`,
      );
    }
  }

  const fullReason = input.reasonDetail
    ? `${input.reasonCategory}: ${input.reasonDetail}`
    : input.reasonCategory;

  const result = await transitionLeadWithVersion(prisma, {
    leadId,
    expectedVersion: input.expectedVersion,
    patch: {
      assignedSalesId: targetSales.id,
      // UC01 4.5d: Nếu người chuyển chưa bấm tiếp nhận thì hệ thống ghi tiếp nhận tại lúc chuyển
      ...(!existing.receivedAt
        ? {
          receivedAt: new Date(),
          receivedByUserId: actor.id,
        }
        : {}),
    },
    activity: {
      actionType: 'reassign_sales',
      fromSalesId: existing.assignedSalesId,
      toSalesId: targetSales.id,
      transferReason: fullReason,
      oldStatus: existing.pipelineStatus,
      newStatus: existing.pipelineStatus,
      actionById: actor.id,
      actorType: 'user',
      note: `Chuyển giao Lead cho ${targetSales.fullName} · Lý do: ${fullReason}`,
    },
  });

  await prisma.notification.create({
    data: {
      userId: targetSales.id,
      title: `Nhận bàn giao Lead ${existing.leadCode}`,
      summary: `${actor.fullName} vừa chuyển giao Lead ${existing.companyName || existing.phone} cho bạn (${fullReason}).`,
      category: 'Lead',
      actionLabel: 'Mở hồ sơ Lead',
      actionUrl: `/leads?leadId=${existing.id}`,
      requiredPermission: 'LEAD_VIEW_OWN',
    },
  });
  bumpDomainRevisions(['leads', 'reports', 'tracking', 'ads', 'notifications'], 'lead_reassigned');

  return result;
}

export async function markLeadSpam(
  actor: SessionUserDto,
  leadId: number,
  input: MarkLeadSpamDto,
) {
  if (containsMonetaryAmountText(input.noteContent)) {
    throw new Error(MONETARY_NOTE_FORBIDDEN_MSG);
  }
  const existing = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!existing) throw new Error('Không tìm thấy hồ sơ Lead.');
  assertLeadMutationScope(actor, existing);

  const isAutoExcludedReason =
    input.spamReason === 'SĐT không tồn tại' ||
    input.spamReason === 'Nhầm máy' ||
    input.spamReason === 'Sai số';

  const updated = await transitionLeadWithVersion(prisma, {
    leadId,
    expectedVersion: input.expectedVersion,
    patch: {
      isSpam: true,
      spamReason: input.spamReason,
      spamAdsExclusionStatus: isAutoExcludedReason ? 'auto_excluded' : 'pending_confirm',
    },
    activity: {
      actionType: 'mark_spam',
      oldStatus: existing.pipelineStatus,
      newStatus: existing.pipelineStatus,
      transferReason: input.spamReason,
      actionById: actor.id,
      actorType: 'user',
      note: `Đánh dấu Spam (${input.spamReason}) · Trạng thái loại trừ Ads: ${isAutoExcludedReason ? 'Tự động loại khỏi L2 & L3' : 'Chờ xác nhận (loại khỏi L2, giữ ở L3)'
        }${input.noteContent ? ` · ${input.noteContent}` : ''}`,
    },
  });
  bumpDomainRevisions(['leads', 'reports', 'tracking', 'ads'], 'lead_marked_spam');
  return updated;
}

export async function createPrivateQuoteVersion(
  actor: SessionUserDto,
  leadId: number,
  input: CreatePrivateQuoteVersionDto,
) {
  if (!canViewPrivateQuoteFinancials(actor.roleCode)) {
    throw new Error('Chỉ Ban Giám đốc, Quản lý và Kinh doanh được phép ghi nhận tiến độ gửi báo giá.');
  }
  if (containsMonetaryAmountText(input.scopeSummary)) {
    throw new Error(
      'Không nhập số tiền, đơn giá hay giá trị báo giá vào hệ thống. Chỉ ghi phạm vi kỹ thuật và tiến độ.',
    );
  }

  const existing = await prisma.lead.findUnique({
    where: { id: leadId },
    include: {
      activities: {
        where: { actionType: 'quote_version' },
        select: { id: true },
      },
    },
  });
  if (!existing) throw new Error('Không tìm thấy hồ sơ Lead.');
  assertLeadMutationScope(actor, existing);

  if (existing.isSuspectedPriceCheck && !input.bypassPriceCheckConfirmed) {
    throw new Error(
      'Hồ sơ này đang gắn cờ "Nghi đối thủ dò giá (E5)". Vui lòng tick xác nhận đã thẩm tra thực tế công trình / được Trưởng phòng duyệt trước khi gửi báo giá.',
    );
  }

  const versionNumber = existing.activities.length + 1;
  const quoteCode = `BG-${existing.leadCode}-V${versionNumber}`;

  const now = new Date();
  const nextStatus =
    input.transitionToQuoteSent && existing.pipelineStatus !== 'won'
      ? 'quote_sent'
      : existing.pipelineStatus === 'new_lead'
        ? 'quoting'
        : existing.pipelineStatus;

  // Payload chỉ chứa thông tin tiến độ — không có số tiền.
  const payloadJson = JSON.stringify({
    quoteCode,
    versionNumber,
    scopeSummary: input.scopeSummary.trim(),
    validUntilDate: input.validUntilDate || null,
    bypassPriceCheckConfirmed: Boolean(input.bypassPriceCheckConfirmed),
  });

  const updated = await transitionLeadWithVersion(prisma, {
    leadId,
    expectedVersion: input.expectedVersion,
    patch: {
      pipelineStatus: nextStatus,
      firstQuoteSentAt:
        nextStatus === 'quote_sent' && !existing.firstQuoteSentAt
          ? now
          : existing.firstQuoteSentAt,
    },
    activity: {
      actionType: 'quote_version',
      oldStatus: existing.pipelineStatus,
      newStatus: nextStatus,
      newValueJson: payloadJson,
      actionById: actor.id,
      actorType: 'user',
      note: `Ghi nhận báo giá ${quoteCode} (Lần ${versionNumber}): ${input.scopeSummary.trim()}`,
    },
  });
  bumpDomainRevisions(['leads', 'reports', 'tracking', 'ads'], 'lead_quote_version_created');
  return updated;
}

export async function bulkReassignLeads(
  actor: SessionUserDto,
  input: BulkReassignLeadsDto,
): Promise<BulkLeadActionResultDto> {
  const uniqueIds = Array.from(new Set(input.leadIds));
  const rows = await prisma.lead.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, leadCode: true, version: true, assignedSalesId: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));

  const succeededIds: number[] = [];
  const skipped: BulkLeadActionResultDto['skipped'] = [];

  for (const leadId of uniqueIds) {
    const row = byId.get(leadId);
    if (!row) {
      skipped.push({ leadId, leadCode: null, reason: 'Không tìm thấy hồ sơ Lead.' });
      continue;
    }
    if (row.assignedSalesId === input.toSalesId) {
      skipped.push({
        leadId,
        leadCode: row.leadCode,
        reason: 'Lead đã thuộc Nhân viên Kinh doanh này.',
      });
      continue;
    }
    try {
      await reassignLeadSales(actor, row.id, {
        expectedVersion: row.version,
        toSalesId: input.toSalesId,
        reasonCategory: input.reasonCategory,
        reasonDetail: input.reasonDetail ?? undefined,
      });
      succeededIds.push(row.id);
    } catch (err) {
      skipped.push({
        leadId: row.id,
        leadCode: row.leadCode,
        reason: err instanceof Error ? err.message : 'Không đủ điều kiện chuyển giao.',
      });
    }
  }

  if (succeededIds.length > 0) {
    await recordAuditLog({
      actorUserId: actor.id,
      action: 'LEAD_BULK_REASSIGN_SALES',
      targetType: 'lead',
      targetId: succeededIds.join(','),
      details: {
        totalRequested: uniqueIds.length,
        succeededCount: succeededIds.length,
        skippedCount: skipped.length,
        toSalesId: input.toSalesId,
        reasonCategory: input.reasonCategory,
      },
    });
    bumpDomainRevisions(
      ['leads', 'reports', 'tracking', 'ads', 'notifications'],
      'lead_bulk_reassign_sales',
    );
  }

  return {
    action: 'reassign_sales',
    totalRequested: uniqueIds.length,
    succeededIds,
    skipped,
  };
}

export async function bulkTransitionLeadsPipeline(
  actor: SessionUserDto,
  input: BulkTransitionPipelineDto,
): Promise<BulkLeadActionResultDto> {
  if (containsMonetaryAmountText(input.noteContent)) {
    throw new Error(MONETARY_NOTE_FORBIDDEN_MSG);
  }
  if (input.toStatus === 'lost' && (!input.reason || !input.reason.trim())) {
    throw new Error(
      'Bắt buộc chọn hoặc nhập lý do khi chuyển trạng thái hàng loạt sang "Thất bại" (UC02 5.1).',
    );
  }

  const uniqueIds = Array.from(new Set(input.leadIds));
  const rows = await prisma.lead.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, leadCode: true, version: true, pipelineStatus: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));

  const succeededIds: number[] = [];
  const skipped: BulkLeadActionResultDto['skipped'] = [];

  for (const leadId of uniqueIds) {
    const row = byId.get(leadId);
    if (!row) {
      skipped.push({ leadId, leadCode: null, reason: 'Không tìm thấy hồ sơ Lead.' });
      continue;
    }
    if (row.pipelineStatus === input.toStatus) {
      skipped.push({
        leadId,
        leadCode: row.leadCode,
        reason: 'Lead đã ở trạng thái Pipeline này.',
      });
      continue;
    }
    try {
      await transitionLeadPipeline(actor, row.id, {
        expectedVersion: row.version,
        toStatus: input.toStatus,
        reason: input.reason ?? undefined,
        noteContent: input.noteContent ?? undefined,
      });
      succeededIds.push(row.id);
    } catch (err) {
      skipped.push({
        leadId: row.id,
        leadCode: row.leadCode,
        reason: err instanceof Error ? err.message : 'Không đủ điều kiện chuyển trạng thái.',
      });
    }
  }

  if (succeededIds.length > 0) {
    await recordAuditLog({
      actorUserId: actor.id,
      action: 'LEAD_BULK_TRANSITION_PIPELINE',
      targetType: 'lead',
      targetId: succeededIds.join(','),
      details: {
        totalRequested: uniqueIds.length,
        succeededCount: succeededIds.length,
        skippedCount: skipped.length,
        toStatus: input.toStatus,
        reason: input.reason || null,
      },
    });
    bumpDomainRevisions(['leads', 'reports', 'tracking', 'ads'], 'lead_bulk_transition_pipeline');
  }

  return {
    action: 'transition_pipeline',
    totalRequested: uniqueIds.length,
    succeededIds,
    skipped,
  };
}



