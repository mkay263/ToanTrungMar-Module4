'use client';

import type React from 'react';
import { useMemo } from 'react';
import {
  PIPELINE_STATUS_LABELS,
  type LeadItemDto,
  type PipelineStatus,
  type SalesAssigneeOptionDto,
  type SessionUserDto,
} from '@toantrung/contracts';
import { apiRequest } from '@/core/http/client';

export type LeadAttachmentCategory = 'site_photo' | 'customer_drawing_doc' | 'other';

export interface UseLeadsSecondaryActionsParams {
  user: SessionUserDto | null;
  selectedLead: LeadItemDto | null;
  leads: LeadItemDto[];
  salesOptions: SalesAssigneeOptionDto[];
  timeFilteredLeads: LeadItemDto[];
  classifyReminderCategories: (l: LeadItemDto) => {
    hasAnyReminder: boolean;
    primaryBadgeText: string;
    primaryActionHint: string;
  };
  attachmentFiles: File[];
  attachmentFile: File | null;
  attachmentType: LeadAttachmentCategory;
  attachmentInputRef: React.RefObject<HTMLInputElement | null>;
  setAttachmentFile: (f: File | null) => void;
  setAttachmentFiles: (f: File[]) => void;
  editingAttachmentId: number | null;
  editingAttachmentName: string;
  editingAttachmentType: LeadAttachmentCategory;
  editingAttachmentReplaceFile: File | null;
  setEditingAttachmentId: (id: number | null) => void;
  setEditingAttachmentReplaceFile: (f: File | null) => void;
  reassignCategory: string;
  isReceivingLeads: boolean;
  setIsReceivingLeads: React.Dispatch<React.SetStateAction<boolean>>;
  setQuickReminderNotes: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  setSubmitting: (b: boolean) => void;
  setErrorMsg: (s: string | null) => void;
  setFeedbackMsg: (s: string | null) => void;
  fetchLeads: () => Promise<void>;
  setSalesOptions: React.Dispatch<React.SetStateAction<SalesAssigneeOptionDto[]>>;
  setSelectedLeadId: (id: number | null) => void;
}

export function useLeadsSecondaryActions(params: UseLeadsSecondaryActionsParams) {
  const {
    user,
    selectedLead,
    salesOptions,
    timeFilteredLeads,
    classifyReminderCategories,
    attachmentFiles,
    attachmentFile,
    attachmentType,
    attachmentInputRef,
    setAttachmentFile,
    setAttachmentFiles,
    editingAttachmentId,
    editingAttachmentName,
    editingAttachmentType,
    editingAttachmentReplaceFile,
    setEditingAttachmentId,
    setEditingAttachmentReplaceFile,
    reassignCategory,
    isReceivingLeads,
    setIsReceivingLeads,
    setQuickReminderNotes,
    setSubmitting,
    setErrorMsg,
    setFeedbackMsg,
    fetchLeads,
    setSalesOptions,
    setSelectedLeadId,
  } = params;

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        resolve(res);
      };
      reader.onerror = () => reject(new Error(`Không thể đọc tệp "${file.name}".`));
      reader.readAsDataURL(file);
    });

  const handleUploadAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    const filesToUpload =
      attachmentFiles.length > 0 ? attachmentFiles : attachmentFile ? [attachmentFile] : [];
    if (!user || !selectedLead || filesToUpload.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const encodedFiles = await Promise.all(
        filesToUpload.map(async (f) => ({
          fileName: f.name,
          mimeType: f.type || 'application/octet-stream',
          base64Data: await fileToBase64(f),
        })),
      );

      await apiRequest(`/api/v1/leads/${selectedLead.id}/attachments`, {
        method: 'POST',
        csrfToken: user.csrfToken,
        body: {
          attachmentType,
          folderPath: '/ho-so-cong-trinh',
          files: encodedFiles,
        },
      });
      setAttachmentFile(null);
      setAttachmentFiles([]);
      if (attachmentInputRef.current) {
        attachmentInputRef.current.value = '';
      }
      setFeedbackMsg(
        filesToUpload.length === 1
          ? `Đã tải lên tệp "${filesToUpload[0].name}" thành công.`
          : `Đã tải lên ${filesToUpload.length} tệp đính kèm thành công.`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tải tệp đính kèm.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEditAttachment = async (attId: number) => {
    if (!user || !selectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      let base64Data: string | undefined;
      let mimeType: string | undefined;
      let nextName = editingAttachmentName.trim();
      if (editingAttachmentReplaceFile) {
        base64Data = await fileToBase64(editingAttachmentReplaceFile);
        mimeType = editingAttachmentReplaceFile.type || 'application/octet-stream';
        if (!nextName) {
          nextName = editingAttachmentReplaceFile.name;
        }
      }
      await apiRequest(`/api/v1/leads/attachments/${attId}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          fileName: nextName || undefined,
          attachmentType: editingAttachmentType,
          base64Data,
          mimeType,
        },
      });
      setEditingAttachmentId(null);
      setEditingAttachmentReplaceFile(null);
      setFeedbackMsg('Đã cập nhật tệp đính kèm thành công.');
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi cập nhật tệp đính kèm.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAttachment = async (attId: number, fileName: string) => {
    if (!user || !selectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/attachments/${attId}`, {
        method: 'DELETE',
        csrfToken: user.csrfToken,
      });
      if (editingAttachmentId === attId) {
        setEditingAttachmentId(null);
      }
      setFeedbackMsg(`Đã xóa tệp "${fileName}" khỏi hồ sơ.`);
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi xóa tệp đính kèm.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredSalesForReassign = useMemo(() => {
    if (reassignCategory === 'Bận') {
      return salesOptions.filter((s) => s.eligibleForBusyTransfer);
    }
    return salesOptions.filter((s) => s.id !== user?.id);
  }, [salesOptions, reassignCategory, user?.id]);

  const handleToggleReceivingStatus = async () => {
    if (!user) return;
    const nextVal = !isReceivingLeads;
    setIsReceivingLeads(nextVal);
    try {
      await apiRequest('/api/v1/leads', {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'set_receiving_status',
          isReceivingLeads: nextVal,
        },
      });
      setFeedbackMsg(
        nextVal
          ? 'Đã bật trạng thái: Sẵn sàng nhận Lead tự động (Round-Robin).'
          : 'Đã tạm ngưng nhận Lead tự động.',
      );
      await fetchLeads();
    } catch (err) {
      setIsReceivingLeads(!nextVal);
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái nhận Lead.');
    }
  };

  const handleReviewSpam = async (decision: 'confirm_spam' | 'restore_lead') => {
    if (!user || !selectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${selectedLead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'review_spam',
          decision,
          expectedVersion: selectedLead.version,
        },
      });
      setFeedbackMsg(
        decision === 'confirm_spam'
          ? `Đã duyệt loại trừ Spam khỏi báo cáo Ads cho ${selectedLead.leadCode}.`
          : `Đã khôi phục hồ sơ ${selectedLead.leadCode} về danh sách Lead hợp lệ.`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi duyệt trạng thái Spam.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReminderNudge = async (
    lead: LeadItemDto,
    reminderLabel: string,
    customMessage?: string,
  ) => {
    if (!user) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${lead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'send_reminder_nudge',
          reminderLabel,
          message: customMessage || '',
        },
      });
      setFeedbackMsg(
        `🔔 Đã gửi thông báo nhắc việc "${reminderLabel}" tới chuông thông báo của ${lead.assignedSalesName || 'NVKD phụ trách'} (${lead.leadCode}).`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gửi thông báo nhắc việc.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchNudgeSales = async (targetSalesId: number | 'all', salesName: string) => {
    if (!user) return;
    const targets = timeFilteredLeads.filter((l) => {
      const r = classifyReminderCategories(l);
      if (!r.hasAnyReminder) return false;
      if (targetSalesId === 'all') return true;
      return (l.assignedSalesId || 0) === targetSalesId;
    });
    if (targets.length === 0) {
      setFeedbackMsg('Không có hồ sơ nào cần gửi thông báo nhắc việc.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const batch = targets.slice(0, 8);
      await Promise.all(
        batch.map((l) => {
          const r = classifyReminderCategories(l);
          return apiRequest(`/api/v1/leads/${l.id}`, {
            method: 'PATCH',
            csrfToken: user.csrfToken,
            body: {
              action: 'send_reminder_nudge',
              reminderLabel: r.primaryBadgeText || 'Nhắc việc tự động',
              message: r.primaryActionHint,
            },
          });
        }),
      );
      setFeedbackMsg(
        `🔔 Đã bắn ${batch.length} thông báo nhắc việc tự động tới ${targetSalesId === 'all' ? 'toàn bộ đội ngũ Sales' : salesName}!`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi gửi thông báo nhắc việc hàng loạt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAckReminder = async (
    lead: LeadItemDto,
    ackType: 'quote_responded' | 'followed_up',
    noteContent: string,
  ) => {
    if (!user) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${lead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'quick_ack_reminder',
          ackType,
          noteContent,
        },
      });
      setQuickReminderNotes((prev) => ({ ...prev, [lead.id]: '' }));
      setFeedbackMsg(
        ackType === 'quote_responded'
          ? `✓ Đã xác nhận khách phản hồi báo giá cho hồ sơ ${lead.leadCode} và hoàn tất nhắc việc.`
          : `✓ Đã ghi nhận kết quả chăm sóc nhắc việc cho hồ sơ ${lead.leadCode}.`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể ghi nhận xử lý nhắc việc.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickTransitionLead = async (
    lead: LeadItemDto,
    toStatus: PipelineStatus,
    noteText: string,
  ) => {
    if (!user) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${lead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'transition_pipeline',
          expectedVersion: lead.version,
          toStatus,
          reason: null,
          noteContent: noteText,
          markQuoteResponded: toStatus === 'won',
          bypassPriceCheckConfirmed: false,
        },
      });
      setFeedbackMsg(
        `✓ Đã chuyển nhanh ${lead.leadCode} sang "${PIPELINE_STATUS_LABELS[toStatus]}".`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể chuyển nhanh tiến độ.');
    } finally {
      setSubmitting(false);
    }
  };


  return {
    handleUploadAttachment,
    handleSaveEditAttachment,
    handleDeleteAttachment,
    filteredSalesForReassign,
    handleToggleReceivingStatus,
    handleReviewSpam,
    handleSendReminderNudge,
    handleBatchNudgeSales,
    handleQuickAckReminder,
    handleQuickTransitionLead,
  };
}
