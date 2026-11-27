'use client';

import React from 'react';
import { Download, FileText, FolderUp, Paperclip, Pencil, Trash2 } from 'lucide-react';
import type { LeadItemDto } from '@toantrung/contracts';

export type LeadAttachmentCategory = 'site_photo' | 'customer_drawing_doc' | 'other';

export interface LeadDetailAttachmentsTabProps {
  selectedLead: LeadItemDto;
  canUploadAttachment: boolean;
  submitting: boolean;
  attachmentType: LeadAttachmentCategory;
  setAttachmentType: React.Dispatch<React.SetStateAction<LeadAttachmentCategory>>;
  attachmentFile: File | null;
  setAttachmentFile: React.Dispatch<React.SetStateAction<File | null>>;
  attachmentFiles: File[];
  setAttachmentFiles: React.Dispatch<React.SetStateAction<File[]>>;
  attachmentInputRef: React.MutableRefObject<HTMLInputElement | null>;
  editingAttachmentId: number | null;
  setEditingAttachmentId: React.Dispatch<React.SetStateAction<number | null>>;
  editingAttachmentName: string;
  setEditingAttachmentName: React.Dispatch<React.SetStateAction<string>>;
  editingAttachmentType: LeadAttachmentCategory;
  setEditingAttachmentType: React.Dispatch<React.SetStateAction<LeadAttachmentCategory>>;
  setEditingAttachmentReplaceFile: React.Dispatch<React.SetStateAction<File | null>>;
  onUploadAttachment: (e: React.FormEvent) => void | Promise<void>;
  onSaveEditAttachment: (attId: number) => void | Promise<void>;
  onDeleteAttachment: (attId: number, fileName: string) => void | Promise<void>;
}

const ACCEPTED_ATTACHMENT_TYPES =
  '.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,.heic,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.dwg,.dxf,.cdr,.ai,.psd,.zip,.rar,.7z,.mp4,.mov,.webm,image/*,video/*,application/pdf';

export function LeadDetailAttachmentsTab({
  selectedLead,
  canUploadAttachment,
  submitting,
  attachmentType,
  setAttachmentType,
  attachmentFile,
  setAttachmentFile,
  attachmentFiles,
  setAttachmentFiles,
  attachmentInputRef,
  editingAttachmentId,
  setEditingAttachmentId,
  editingAttachmentName,
  setEditingAttachmentName,
  editingAttachmentType,
  setEditingAttachmentType,
  setEditingAttachmentReplaceFile,
  onUploadAttachment,
  onSaveEditAttachment,
  onDeleteAttachment,
}: LeadDetailAttachmentsTabProps) {
  return (
    <div className="space-y-4 text-xs">
      <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Paperclip className="w-4 h-4 text-[#1E3A8A]" />
            <div>
              <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">
                Tệp đính kèm hiện trạng công trình, bản vẽ &amp; hồ sơ dự án
              </h3>
              <p className="text-slate-500 text-[11px]">
                Hỗ trợ đa định dạng: Ảnh/Video (PNG, JPG, WEBP, HEIC, MP4), Bản vẽ (CAD DWG/DXF, PDF, AI, CDR), Văn phòng (Word, Excel, PowerPoint, TXT) &amp; File nén (ZIP, RAR)
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1E3A8A] font-bold text-xs">
            {selectedLead.attachments?.length || 0} tệp đã tải lên
          </span>
        </div>

        {canUploadAttachment && !selectedLead.isAnonymized && (
          <form
            onSubmit={(e) => void onUploadAttachment(e)}
            className="p-4 rounded-2xl bg-slate-50/80 border border-dashed border-blue-300 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <select
                  value={attachmentType}
                  onChange={(e) => setAttachmentType(e.target.value as LeadAttachmentCategory)}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800 text-xs"
                >
                  <option value="site_photo">📷 Ảnh / Video hiện trạng công trình</option>
                  <option value="customer_drawing_doc">📐 Bản vẽ kỹ thuật (CAD / PDF / 3D)</option>
                  <option value="other">📄 Hồ sơ dự án (Word / Excel / ZIP / Khác)</option>
                </select>
                <input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_ATTACHMENT_TYPES}
                  onChange={(e) => {
                    const list = e.target.files ? Array.from(e.target.files) : [];
                    setAttachmentFiles(list);
                    setAttachmentFile(list[0] || null);
                  }}
                  className="text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-[#1E3A8A] hover:file:bg-blue-100"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || (attachmentFiles.length === 0 && !attachmentFile)}
                className="h-9 px-4 rounded-xl bg-[#1E3A8A] hover:bg-blue-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-2xs shrink-0 transition"
              >
                <FolderUp className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Đang tải lên...'
                    : attachmentFiles.length > 1
                      ? `Tải ${attachmentFiles.length} tệp lên`
                      : 'Tải tệp lên'}
                </span>
              </button>
            </div>

            {attachmentFiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-slate-500">
                  Đã chọn ({attachmentFiles.length}):
                </span>
                {attachmentFiles.map((f, idx) => (
                  <span
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-blue-200 text-[11px] font-medium text-slate-700"
                  >
                    <span className="truncate max-w-[180px]">{f.name}</span>
                    <span className="text-slate-400">
                      ({Math.max(1, Math.round(f.size / 1024))} KB)
                    </span>
                  </span>
                ))}
              </div>
            )}
          </form>
        )}

        {selectedLead.attachments && selectedLead.attachments.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5">
            {selectedLead.attachments.map((att) => {
              const lower = att.fileName.toLowerCase();
              const extBadge = lower.endsWith('.pdf')
                ? { label: 'PDF', style: 'bg-rose-50 border-rose-200 text-rose-700' }
                : lower.endsWith('.doc') || lower.endsWith('.docx')
                  ? { label: 'DOC', style: 'bg-blue-50 border-blue-200 text-blue-700' }
                  : lower.endsWith('.xls') || lower.endsWith('.xlsx') || lower.endsWith('.csv')
                    ? { label: 'XLS', style: 'bg-emerald-50 border-emerald-200 text-emerald-700' }
                    : lower.endsWith('.dwg') || lower.endsWith('.dxf')
                      ? { label: 'CAD', style: 'bg-amber-50 border-amber-200 text-amber-800' }
                      : lower.endsWith('.zip') || lower.endsWith('.rar') || lower.endsWith('.7z')
                        ? { label: 'ZIP', style: 'bg-purple-50 border-purple-200 text-purple-700' }
                        : lower.endsWith('.mp4') || lower.endsWith('.mov') || lower.endsWith('.webm')
                          ? { label: 'VID', style: 'bg-indigo-50 border-indigo-200 text-indigo-700' }
                          : { label: 'IMG', style: 'bg-sky-50 border-sky-200 text-[#1E3A8A]' };

              const isEditingThis = editingAttachmentId === att.id;

              return (
                <div
                  key={att.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 hover:border-blue-300 shadow-2xs transition space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl border grid place-items-center shrink-0 font-extrabold text-xs ${extBadge.style}`}
                      >
                        {extBadge.label}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900 truncate text-xs sm:text-sm">
                            {att.fileName}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                            {att.fileType === 'site_photo'
                              ? 'Ảnh/Video hiện trạng'
                              : att.fileType === 'cad_drawing'
                                ? 'Bản vẽ kỹ thuật'
                                : 'Tài liệu dự án'}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 mt-0.5 block">
                          Người tải: <strong className="text-slate-700">{att.uploadedByName}</strong>
                          {att.createdAt ? ` · ${new Date(att.createdAt).toLocaleString('vi-VN')}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <a
                        href={att.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-2.5 rounded-lg bg-blue-50 hover:bg-[#1E3A8A] text-[#1E3A8A] hover:text-white border border-blue-200 font-bold text-xs inline-flex items-center gap-1 transition"
                        title="Mở xem hoặc tải tệp về máy"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Xem / Tải</span>
                      </a>

                      {canUploadAttachment && !selectedLead.isAnonymized && (
                        <>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              if (isEditingThis) {
                                setEditingAttachmentId(null);
                                setEditingAttachmentReplaceFile(null);
                              } else {
                                setEditingAttachmentId(att.id);
                                setEditingAttachmentName(att.fileName);
                                setEditingAttachmentType(
                                  att.fileType === 'site_photo'
                                    ? 'site_photo'
                                    : att.fileType === 'cad_drawing'
                                      ? 'customer_drawing_doc'
                                      : 'other',
                                );
                                setEditingAttachmentReplaceFile(null);
                              }
                            }}
                            className={`h-8 px-2.5 rounded-lg border font-bold text-xs inline-flex items-center gap-1 transition ${
                              isEditingThis
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                            }`}
                            title="Sửa tên tệp, đổi phân loại hoặc thay bằng tệp mới"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Sửa</span>
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void onDeleteAttachment(att.id, att.fileName)}
                            className="h-8 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 font-bold text-xs inline-flex items-center gap-1 transition"
                            title="Xóa tệp đính kèm này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Khung sửa trực tiếp tệp đính kèm */}
                  {isEditingThis && (
                    <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5 animate-in fade-in duration-150">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Tên tệp đính kèm
                          </label>
                          <input
                            type="text"
                            value={editingAttachmentName}
                            onChange={(e) => setEditingAttachmentName(e.target.value)}
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Phân loại tệp
                          </label>
                          <select
                            value={editingAttachmentType}
                            onChange={(e) =>
                              setEditingAttachmentType(e.target.value as LeadAttachmentCategory)
                            }
                            className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="site_photo">📷 Ảnh / Video hiện trạng</option>
                            <option value="customer_drawing_doc">📐 Bản vẽ kỹ thuật</option>
                            <option value="other">📄 Hồ sơ dự án khác</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-600">
                            Thay bằng file khác (tùy chọn):
                          </span>
                          <input
                            type="file"
                            accept={ACCEPTED_ATTACHMENT_TYPES}
                            onChange={(e) => {
                              const f = e.target.files?.[0] || null;
                              setEditingAttachmentReplaceFile(f);
                              if (f) setEditingAttachmentName(f.name);
                            }}
                            className="text-[11px] text-slate-700 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-white file:text-amber-900"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 self-end sm:self-auto">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAttachmentId(null);
                              setEditingAttachmentReplaceFile(null);
                            }}
                            className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-slate-600 font-semibold text-xs"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void onSaveEditAttachment(att.id)}
                            className="h-8 px-3.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white font-bold text-xs transition"
                          >
                            Lưu thay đổi
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl text-slate-400">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-semibold text-slate-600 text-xs sm:text-sm">
              Chưa có tệp đính kèm nào trong hồ sơ này
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Hỗ trợ tải lên Ảnh, Video, PDF, Word, Excel, Bản vẽ AutoCAD (DWG/DXF), File nén ZIP/RAR...
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
