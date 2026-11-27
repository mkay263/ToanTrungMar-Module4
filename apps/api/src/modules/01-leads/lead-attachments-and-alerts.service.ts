import { prisma } from '@toantrung/database';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import {
  hasBaPermission,
  type PriceCheckAlertDto,
  type SessionUserDto,
} from '@toantrung/contracts';
import {
  deletePrivateBusinessFile,
  savePrivateBusinessFile,
} from '../../core/storage/private-files.service';
import {
  assertLeadMutationScope,
  maskPhone,
  normalizeLookupText,
} from './lead-catalog-and-helpers';

export async function uploadLeadAttachment(params: {
  actor: SessionUserDto;
  leadId: number;
  attachmentType: 'site_photo' | 'customer_drawing_doc' | 'other' | 'quote_doc';
  folderPath?: string | null;
  fileName: string;
  fileBuffer: Buffer;
  declaredMimeType: string;
}) {
  const lead = await prisma.lead.findUnique({ where: { id: params.leadId } });
  if (!lead) throw new Error('Không tìm thấy hồ sơ Lead.');
  assertLeadMutationScope(params.actor, lead);

  const saved = savePrivateBusinessFile({
    bucket: 'leads',
    prefix: `lead-${params.leadId}-${params.attachmentType}`,
    fileBuffer: params.fileBuffer,
    declaredMimeType: params.declaredMimeType,
    originalFileName: params.fileName,
    allowPdfOrDoc: true,
  });

  const attachment = await prisma.leadAttachment.create({
    data: {
      leadId: params.leadId,
      attachmentType: params.attachmentType,
      folderPath:
        params.folderPath ||
        (params.attachmentType === 'quote_doc' ? '/ho-so-bao-gia-kin' : '/ho-so-cong-trinh'),
      fileName: params.fileName,
      fileUrl: saved.storageObjectKey,
      fileSizeKb: Math.max(1, Math.round(saved.fileSizeBytes / 1024)),
      uploadedById: params.actor.id,
    },
  });

  const typeLabel =
    params.attachmentType === 'site_photo'
      ? 'Ảnh/Video hiện trạng'
      : params.attachmentType === 'customer_drawing_doc'
        ? 'Bản vẽ kỹ thuật'
        : 'Tài liệu dự án';

  await prisma.leadActivity.create({
    data: {
      leadId: params.leadId,
      actionType: 'upload_attachment',
      actionById: params.actor.id,
      actorType: 'user',
      note: `Tải lên tệp đính kèm "${params.fileName}" (${typeLabel})`,
    },
  });

  return attachment;
}

export async function updateLeadAttachment(params: {
  actor: SessionUserDto;
  attachmentId: number;
  fileName?: string;
  attachmentType?: 'site_photo' | 'customer_drawing_doc' | 'other';
  fileBuffer?: Buffer | null;
  declaredMimeType?: string | null;
}) {
  const existing = await prisma.leadAttachment.findUnique({
    where: { id: params.attachmentId },
    include: { lead: true },
  });
  if (!existing) throw new Error('Không tìm thấy tệp đính kèm.');
  assertLeadMutationScope(params.actor, existing.lead);

  const nextFileName = (params.fileName || existing.fileName).trim() || existing.fileName;
  const nextType = params.attachmentType || (existing.attachmentType as 'site_photo' | 'customer_drawing_doc' | 'other');

  let nextFileUrl = existing.fileUrl;
  let nextFileSizeKb = existing.fileSizeKb;

  if (params.fileBuffer && params.fileBuffer.length > 0) {
    const saved = savePrivateBusinessFile({
      bucket: 'leads',
      prefix: `lead-${existing.leadId}-${nextType}`,
      fileBuffer: params.fileBuffer,
      declaredMimeType: params.declaredMimeType || 'application/octet-stream',
      originalFileName: nextFileName,
      allowPdfOrDoc: true,
    });
    deletePrivateBusinessFile(existing.fileUrl);
    nextFileUrl = saved.storageObjectKey;
    nextFileSizeKb = Math.max(1, Math.round(saved.fileSizeBytes / 1024));
  }

  const updated = await prisma.leadAttachment.update({
    where: { id: existing.id },
    data: {
      fileName: nextFileName,
      attachmentType: nextType,
      fileUrl: nextFileUrl,
      fileSizeKb: nextFileSizeKb,
    },
  });

  await prisma.leadActivity.create({
    data: {
      leadId: existing.leadId,
      actionType: 'upload_attachment',
      actionById: params.actor.id,
      actorType: 'user',
      note:
        params.fileBuffer && params.fileBuffer.length > 0
          ? `Cập nhật & thay thế tệp đính kèm "${nextFileName}"`
          : `Cập nhật thông tin tệp đính kèm: "${existing.fileName}" → "${nextFileName}"`,
    },
  });

  return updated;
}

export async function deleteLeadAttachment(params: {
  actor: SessionUserDto;
  attachmentId: number;
}) {
  const existing = await prisma.leadAttachment.findUnique({
    where: { id: params.attachmentId },
    include: { lead: true },
  });
  if (!existing) throw new Error('Không tìm thấy tệp đính kèm.');
  assertLeadMutationScope(params.actor, existing.lead);

  await prisma.leadAttachment.delete({
    where: { id: existing.id },
  });

  // Giữ nguyên tệp vật lý trong kho riêng tư và lưu tham chiếu vào Lịch sử hồ sơ để vẫn tra cứu / tải lại khi cần.
  await prisma.leadActivity.create({
    data: {
      leadId: existing.leadId,
      actionType: 'upload_attachment',
      actionById: params.actor.id,
      actorType: 'user',
      oldValueJson: JSON.stringify({
        archivedAttachment: {
          originalAttachmentId: existing.id,
          fileName: existing.fileName,
          fileUrl: existing.fileUrl,
          fileSizeKb: existing.fileSizeKb,
          attachmentType: existing.attachmentType,
          deletedById: params.actor.id,
          deletedByName: params.actor.fullName,
          deletedAt: new Date().toISOString(),
        },
      }),
      note: `Đã xóa tệp đính kèm "${existing.fileName}" khỏi danh sách hiện hành (tệp vẫn được lưu trữ tại mục Lịch sử)`,
    },
  });

  return { id: existing.id, fileName: existing.fileName, archivedInHistory: true };
}

export async function createCompetitorPriceCheckAlert(params: {
  actor: SessionUserDto;
  leadId: number;
  reasonEvidence: string;
  screenshotBuffer?: Buffer | null;
  screenshotMimeType?: string | null;
}) {
  const lead = await prisma.lead.findUnique({ where: { id: params.leadId } });
  if (!lead) throw new Error('Không tìm thấy hồ sơ Lead.');
  assertLeadMutationScope(params.actor, lead);

  let chatScreenshotUrl: string | null = null;
  if (params.screenshotBuffer && params.screenshotBuffer.length > 0) {
    const saved = savePrivateBusinessFile({
      bucket: 'leads',
      prefix: `pricecheck-${params.leadId}`,
      fileBuffer: params.screenshotBuffer,
      declaredMimeType: params.screenshotMimeType || 'image/png',
    });
    chatScreenshotUrl = saved.storageObjectKey;
  }

  const companyNorm = normalizeLookupText(lead.companyName);

  const alert = await prisma.$transaction(async (tx) => {
    // E8: Cảnh báo dò giá trùng -> nếu SĐT hoặc Tên công ty đã có cảnh báo "Đang hiển thị" (active), gộp thông tin bổ sung vào cảnh báo đang có
    const existingActiveAlert = await tx.priceCheckAlert.findFirst({
      where: {
        status: 'active',
        OR: [
          { phone: lead.phone },
          ...(companyNorm ? [{ normalizedLookupKey: { contains: companyNorm } }] : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    let savedAlert;
    if (existingActiveAlert) {
      const mergedReason = `${existingActiveAlert.reason}\n[Bổ sung bởi ${params.actor.fullName} lúc ${new Date().toLocaleString('vi-VN')}]: ${params.reasonEvidence}`;
      savedAlert = await tx.priceCheckAlert.update({
        where: { id: existingActiveAlert.id },
        data: {
          reason: mergedReason,
          ...(chatScreenshotUrl ? { chatScreenshotUrl } : {}),
        },
      });
    } else {
      savedAlert = await tx.priceCheckAlert.create({
        data: {
          leadId: lead.id,
          phone: lead.phone,
          companyName: lead.companyName,
          normalizedLookupKey: companyNorm || null,
          reason: params.reasonEvidence,
          chatScreenshotUrl,
          status: 'active',
          createdByUserId: params.actor.id,
        },
      });
    }

    await tx.lead.updateMany({
      where: {
        OR: [
          { phone: lead.phone },
          ...(companyNorm ? [{ normalizedLookupKey: { contains: companyNorm } }] : []),
        ],
      },
      data: {
        isSuspectedPriceCheck: true,
      },
    });

    await tx.leadActivity.create({
      data: {
        leadId: lead.id,
        actionType: 'price_check_alert',
        actionById: params.actor.id,
        actorType: 'user',
        note: existingActiveAlert
          ? `Bổ sung thông tin vào cảnh báo dò giá #${existingActiveAlert.id} (E8): ${params.reasonEvidence}`
          : `Đăng cảnh báo nghi đối thủ dò giá: ${params.reasonEvidence}`,
      },
    });

    return savedAlert;
  });

  // Gửi thông báo cho toàn bộ NVKD, Marketing và Ads theo UC01 4.5
  const recipients = await prisma.user.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      role: { roleCode: { in: ['SALES', 'SALES_LEAD', 'MKT_STAFF', 'MKT_LEAD', 'ADS'] } },
    },
    select: { id: true },
  });

  if (recipients.length > 0) {
    await prisma.notification.createMany({
      data: recipients.map((r) => ({
        userId: r.id,
        title: `Cảnh báo nghi dò giá: ${lead.companyName || lead.leadCode}`,
        summary: `${params.actor.fullName} vừa đăng cảnh báo dò giá cho SĐT ${maskPhone(lead.phone)}: ${params.reasonEvidence}`,
        category: 'Cảnh báo dò giá',
        actionLabel: 'Xem danh sách Lead',
        actionUrl: '/leads',
        requiredPermission: 'LEAD_VIEW_OWN',
      })),
    });
  }

  return alert;
}

/**
 * UC01 5.3: Gỡ cảnh báo dò giá ("Đã gỡ") — Chỉ người đăng cảnh báo (hoặc Admin) được gỡ, bắt buộc nhập lý do.
 * Sau khi gỡ, các Lead liên quan tự động bỏ cờ "Nghi dò giá".
 */
export async function dismissCompetitorPriceCheckAlert(params: {
  actor: SessionUserDto;
  alertId: number;
  dismissReason: string;
}) {
  const reasonTrimmed = (params.dismissReason || '').trim();
  if (!reasonTrimmed) {
    throw new Error('Bắt buộc nhập lý do gỡ cảnh báo dò giá (ví dụ: nhầm khách thật) theo UC01 5.3.');
  }

  const alert = await prisma.priceCheckAlert.findUnique({
    where: { id: params.alertId },
  });
  if (!alert) {
    throw new Error('Không tìm thấy cảnh báo dò giá.');
  }
  if (alert.status === 'dismissed') {
    throw new Error('Cảnh báo dò giá này đã được gỡ trước đó.');
  }
  if (alert.createdByUserId !== params.actor.id && params.actor.roleCode !== 'ADMIN') {
    throw new Error('Theo UC01 5.3, chỉ nhân viên đã đăng cảnh báo này (hoặc Admin) mới được phép gỡ cảnh báo.');
  }

  const companyNorm = alert.normalizedLookupKey || normalizeLookupText(alert.companyName);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.priceCheckAlert.update({
      where: { id: alert.id },
      data: {
        status: 'dismissed',
        reason: `${alert.reason}\n[Đã gỡ bởi ${params.actor.fullName} lúc ${new Date().toLocaleString('vi-VN')} — Lý do: ${reasonTrimmed}]`,
      },
    });

    // Kiểm tra xem còn cảnh báo active nào khác cho cùng SĐT / Công ty không
    const remainingActive = await tx.priceCheckAlert.count({
      where: {
        id: { not: alert.id },
        status: 'active',
        OR: [
          { phone: alert.phone },
          ...(companyNorm ? [{ normalizedLookupKey: { contains: companyNorm } }] : []),
        ],
      },
    });

    if (remainingActive === 0) {
      await tx.lead.updateMany({
        where: {
          OR: [
            { phone: alert.phone },
            ...(companyNorm ? [{ normalizedLookupKey: { contains: companyNorm } }] : []),
          ],
        },
        data: {
          isSuspectedPriceCheck: false,
        },
      });
    }

    await tx.leadActivity.create({
      data: {
        leadId: alert.leadId,
        actionType: 'price_check_alert',
        actionById: params.actor.id,
        actorType: 'user',
        note: `Đã gỡ cảnh báo dò giá #${alert.id} (UC01 5.3) · Lý do: ${reasonTrimmed}`,
      },
    });

    return updated;
  });
}

/**
 * M05 -> M01 Service Boundary (UC06 bước 7):
 * Ghi lịch sử hoạt động Lead và gửi thông báo cho NVKD khi bản phối cảnh 3D hoàn thiện.
 */
export async function notifyLeadSalesOnDesignCompleted(params: {
  leadId: number;
  designRequestId: number;
  versionNumber: number;
  actor: SessionUserDto;
  note?: string;
  storageObjectKey?: string;
  fileSizeBytes?: number | null;
}) {
  const lead = await prisma.lead.findUnique({
    where: { id: params.leadId },
    select: {
      id: true,
      leadCode: true,
      companyName: true,
      contactName: true,
      assignedSalesId: true,
      createdByUserId: true,
    },
  });
  if (!lead) return;

  if (params.storageObjectKey) {
    const existingAtt = await prisma.leadAttachment.findFirst({
      where: {
        leadId: lead.id,
        fileUrl: params.storageObjectKey,
      },
    });
    if (!existingAtt) {
      await prisma.leadAttachment.create({
        data: {
          leadId: lead.id,
          attachmentType: 'site_photo',
          folderPath: '/phoi-canh-3d-ai',
          fileName: `Phoi-canh-3D-${lead.leadCode}-Req${params.designRequestId}-v${params.versionNumber}.png`,
          fileUrl: params.storageObjectKey,
          fileSizeKb: Math.max(1, Math.round((params.fileSizeBytes || 204800) / 1024)),
          uploadedById: params.actor.id,
        },
      });
    }
  }

  await prisma.leadActivity.create({
    data: {
      leadId: lead.id,
      actionType: 'design_completed',
      actionById: params.actor.id,
      actorType: 'user',
      note:
        params.note ||
        `Designer ${params.actor.fullName} đã hoàn thiện và đính kèm tự động bản phối cảnh 3D v${params.versionNumber} (Yêu cầu #${params.designRequestId}) vào hồ sơ Lead.`,
    },
  });

  const targetUserIds = Array.from(
    new Set([lead.assignedSalesId, lead.createdByUserId].filter((id): id is number => Boolean(id))),
  );

  if (targetUserIds.length > 0) {
    await prisma.notification.createMany({
      data: targetUserIds.map((uid) => ({
        userId: uid,
        title: `Hoàn thiện phối cảnh 3D: ${lead.leadCode}`,
        summary: `${params.actor.fullName} đã hoàn tất bản phối cảnh v${params.versionNumber} cho ${lead.companyName || lead.contactName || lead.leadCode}.`,
        category: 'Thiết kế 3D',
        actionLabel: 'Xem bản phối cảnh',
        actionUrl: `/design?leadId=${lead.id}`,
        requiredPermission: 'LEAD_VIEW_OWN',
      })),
    });
  }
}

/**
 * UC01 4.4 & UC03 BR6: Duyệt hàng đợi Spam chờ xác nhận (pending_confirm -> confirmed_excluded hoặc khôi phục)
 */
export async function reviewPendingSpamLead(
  actor: SessionUserDto,
  leadId: number,
  decision: 'CONFIRM_SPAM' | 'RESTORE_VALID',
  note?: string,
) {
  if (!['SALES_LEAD', 'MKT_LEAD', 'BOD', 'ADMIN'].includes(actor.roleCode)) {
    throw new Error('Chỉ Trưởng nhóm Kinh doanh / Marketing, Giám đốc hoặc Admin được duyệt hàng đợi Spam chờ xác nhận.');
  }

  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error('Không tìm thấy hồ sơ Lead.');

  const isConfirmSpam = decision === 'CONFIRM_SPAM';
  const updated = await prisma.lead.update({
    where: { id: leadId },
    data: {
      isSpam: isConfirmSpam,
      spamAdsExclusionStatus: isConfirmSpam ? 'confirmed_excluded' : 'none',
      version: { increment: 1 },
    },
  });

  await prisma.leadActivity.create({
    data: {
      leadId,
      actionType: isConfirmSpam ? 'spam_confirmed_excluded' : 'spam_restored_valid',
      actionById: actor.id,
      actorType: 'user',
      note:
        note ||
        (isConfirmSpam
          ? 'Quản lý xác nhận Spam: Đã loại trừ khỏi mẫu số L3 / tập học Ads (UC03 BR6).'
          : 'Quản lý khôi phục Lead hợp lệ từ hàng đợi chờ duyệt Spam.'),
    },
  });

  return updated;
}
