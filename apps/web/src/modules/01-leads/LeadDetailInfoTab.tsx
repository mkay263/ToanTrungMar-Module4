'use client';

import React from 'react';
import { Layers, Pencil, Search } from 'lucide-react';
import {
  CONTACT_CHANNEL_LABELS,
  formatLeadLocationLabel,
  hasBaPermission,
  type LeadItemDto,
  type ProductCatalogDto,
  type SessionUserDto,
} from '@toantrung/contracts';
import { VietnamAddressFields } from './VietnamAddressFields';
import { LeadReturningHistoryCard } from './LeadReturningHistoryCard';
import type { FraudEvaluationResult } from './leads-helpers';

export interface LeadDetailInfoTabProps {
  user: SessionUserDto | null;
  selectedLead: LeadItemDto;
  leads: LeadItemDto[];
  products: ProductCatalogDto[];
  selectedFraud: FraudEvaluationResult;
  selectedHorizon: {
    key: string;
    shortLabel: string;
    badgeClass: string;
  };
  canEditSelectedLead: boolean;
  submitting: boolean;
  editPhone: string;
  setEditPhone: React.Dispatch<React.SetStateAction<string>>;
  editContactName: string;
  setEditContactName: React.Dispatch<React.SetStateAction<string>>;
  editEmail: string;
  setEditEmail: React.Dispatch<React.SetStateAction<string>>;
  editCompanyName: string;
  setEditCompanyName: React.Dispatch<React.SetStateAction<string>>;
  editProjectName: string;
  setEditProjectName: React.Dispatch<React.SetStateAction<string>>;
  editSelfSource: string;
  setEditSelfSource: React.Dispatch<React.SetStateAction<string>>;
  editProvince: string;
  setEditProvince: React.Dispatch<React.SetStateAction<string>>;
  editDistrict: string;
  setEditDistrict: React.Dispatch<React.SetStateAction<string>>;
  editWard: string;
  setEditWard: React.Dispatch<React.SetStateAction<string>>;
  editAddress: string;
  setEditAddress: React.Dispatch<React.SetStateAction<string>>;
  editProductIds: number[];
  setEditProductIds: React.Dispatch<React.SetStateAction<number[]>>;
  editCustomServiceItems: string[];
  setEditCustomServiceItems: React.Dispatch<React.SetStateAction<string[]>>;
  editCustomServiceDraft: string;
  setEditCustomServiceDraft: React.Dispatch<React.SetStateAction<string>>;
  editProductSearch: string;
  setEditProductSearch: React.Dispatch<React.SetStateAction<string>>;
  editActiveProductGroup: string;
  setEditActiveProductGroup: React.Dispatch<React.SetStateAction<string>>;
  editCustomProductNote: string;
  setEditCustomProductNote: React.Dispatch<React.SetStateAction<string>>;
  editUpdateNote: string;
  setEditUpdateNote: React.Dispatch<React.SetStateAction<string>>;
  onUpdateLeadInfo: (e: React.FormEvent) => void | Promise<void>;
  onOpenProductCatalogModal: () => void;
  onCloseModal: () => void;
  onSelectLead: (leadId: number) => void;
  onFeedback: (msg: string) => void;
}

export function LeadDetailInfoTab({
  user,
  selectedLead,
  leads,
  products,
  selectedFraud,
  selectedHorizon,
  canEditSelectedLead,
  submitting,
  editPhone,
  setEditPhone,
  editContactName,
  setEditContactName,
  editEmail,
  setEditEmail,
  editCompanyName,
  setEditCompanyName,
  editProjectName,
  setEditProjectName,
  editSelfSource,
  setEditSelfSource,
  editProvince,
  setEditProvince,
  editDistrict,
  setEditDistrict,
  editWard,
  setEditWard,
  editAddress,
  setEditAddress,
  editProductIds,
  setEditProductIds,
  editCustomServiceItems,
  setEditCustomServiceItems,
  editCustomServiceDraft,
  setEditCustomServiceDraft,
  editProductSearch,
  setEditProductSearch,
  editActiveProductGroup,
  setEditActiveProductGroup,
  editCustomProductNote,
  setEditCustomProductNote,
  editUpdateNote,
  setEditUpdateNote,
  onUpdateLeadInfo,
  onOpenProductCatalogModal,
  onCloseModal,
  onSelectLead,
  onFeedback,
}: LeadDetailInfoTabProps) {
  const handleInheritFromLead = (hist: LeadItemDto, includeProjectAndProducts: boolean) => {
    if (hist.companyName) setEditCompanyName(hist.companyName);
    if (hist.contactName) setEditContactName(hist.contactName);
    if (includeProjectAndProducts && hist.projectName) setEditProjectName(hist.projectName);
    if (hist.email) setEditEmail(hist.email);
    if (hist.installationAddress) setEditAddress(hist.installationAddress);
    if (includeProjectAndProducts && hist.products.length > 0) {
      setEditProductIds(hist.products.map((p) => p.id));
    }
    onFeedback(
      includeProjectAndProducts
        ? `Đã kế thừa thông tin khách hàng từ hồ sơ cũ ${hist.leadCode}.`
        : `Đã kế thừa thông tin công ty & địa chỉ từ hồ sơ khách cũ ${hist.leadCode}.`,
    );
  };

  return (
    <div className="space-y-3.5 text-sm">
      {/* 0. Khung Lịch Sử Khách Liên Hệ Lại */}
      <LeadReturningHistoryCard
        selectedLead={selectedLead}
        leads={leads}
        selectedFraud={selectedFraud}
        canEditSelectedLead={canEditSelectedLead}
        onInheritFromLead={handleInheritFromLead}
        onSelectLead={onSelectLead}
      />

      {canEditSelectedLead ? (
        <form onSubmit={(e) => void onUpdateLeadInfo(e)} className="space-y-3.5">
          {/* 1. Khối Thông tin Khách hàng & Công trình (Lưới 3 cột gọn gàng) */}
          <div className="p-4 rounded-xl border border-slate-200/90 bg-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="font-bold text-slate-900 text-sm">
                1. Thông tin Khách hàng &amp; Địa điểm Công trình
              </span>
              <span className="text-[11px] text-slate-400">
                Phiên bản v{selectedLead.version}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Số điện thoại (10 số) *
                </label>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  inputMode="numeric"
                  pattern="0[0-9]{9}"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono font-semibold text-[#1E3A8A] focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Người liên hệ
                </label>
                <input
                  type="text"
                  value={editContactName}
                  onChange={(e) => setEditContactName(e.target.value)}
                  placeholder="Họ tên khách hàng..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 font-medium text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="email@congty.vn"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Đơn vị / Công ty
                </label>
                <input
                  type="text"
                  value={editCompanyName}
                  onChange={(e) => setEditCompanyName(e.target.value)}
                  placeholder="Tên doanh nghiệp / đơn vị..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 font-medium text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tên công trình / Dự án cụ thể
                </label>
                <input
                  type="text"
                  value={editProjectName}
                  onChange={(e) => setEditProjectName(e.target.value)}
                  placeholder="VD: Hội trường UBND Q.1, Showroom Toyota Thủ Đức..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 font-medium text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
                />
                <span className="block text-[10.5px] text-slate-400 mt-0.5">
                  Tên công trình dùng kiểm tra trùng dự án; chủng loại SP tick chọn ở khối bên dưới.
                </span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nguồn dự án *
                </label>
                <select
                  value={
                    !editSelfSource ||
                    editSelfSource === 'Nhập tay' ||
                    editSelfSource === 'Chưa xác định'
                      ? selectedLead.contactChannel === 'zalo'
                        ? 'Zalo'
                        : selectedLead.contactChannel === 'form_web'
                          ? 'Website Toàn Trung'
                          : selectedLead.contactChannel === 'google_lead_form'
                            ? 'Google Ads'
                            : 'SĐT / Hotline'
                      : editSelfSource
                  }
                  onChange={(e) => setEditSelfSource(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                >
                  <option value="SĐT / Hotline">SĐT / Hotline</option>
                  <option value="Zalo">Zalo</option>
                  <option value="Website Toàn Trung">Website Toàn Trung</option>
                  <option value="Google Ads">Google Ads</option>
                  <option value="Fanpage Facebook">Fanpage Facebook</option>
                  <option value="Email Dự án">Email Dự án</option>
                  <option value="Khách cũ / Giới thiệu">Khách cũ / Giới thiệu</option>
                  <option value="Hồ sơ Đấu thầu">Hồ sơ Đấu thầu</option>
                </select>
              </div>

              <VietnamAddressFields
                province={editProvince}
                onProvinceChange={setEditProvince}
                district={editDistrict}
                onDistrictChange={setEditDistrict}
                ward={editWard}
                onWardChange={setEditWard}
                installationAddress={editAddress}
                onInstallationAddressChange={setEditAddress}
              />
            </div>
          </div>

          {/* 2. Khối Sản phẩm quan tâm */}
          <div className="p-4 rounded-xl border border-slate-200/90 bg-white space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#1E3A8A]" />
                <span className="font-bold text-slate-900 text-sm">
                  2. Sản phẩm quan tâm *
                </span>
              </div>
              <div className="flex items-center gap-2">
                {user && hasBaPermission(user.roleCode, 'SYSTEM_USER_ADMIN') && (
                  <button
                    type="button"
                    onClick={onOpenProductCatalogModal}
                    className="px-2 py-0.5 rounded-md border border-blue-200 bg-white hover:bg-blue-50 text-[#1E3A8A] text-[11px] font-bold transition"
                  >
                    + Quản lý danh mục
                  </button>
                )}
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#1E3A8A] text-xs font-bold">
                  Đã chọn {editProductIds.length + editCustomServiceItems.length} sản phẩm
                </span>
              </div>
            </div>

            {/* Thanh tìm kiếm sản phẩm + Các thẻ sản phẩm đã chọn */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative w-full sm:w-80 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={editProductSearch}
                  onChange={(e) => setEditProductSearch(e.target.value)}
                  placeholder="Tìm sản phẩm (ví dụ: Màn hình LED, Bảng điện tử...)"
                  className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                />
                {editProductSearch && (
                  <button
                    type="button"
                    onClick={() => setEditProductSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold"
                  >
                    ×
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {products
                  .filter((p) => editProductIds.includes(p.id))
                  .map((sel) => (
                    <span
                      key={sel.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1E3A8A] text-xs font-semibold"
                    >
                      <span>
                        {sel.productName
                          .replace(/^Khác\s*\(([^)]+)\)$/i, '$1 khác')
                          .replace(/\s*\([^)]*\)/g, '')
                          .trim()}
                      </span>
                      {editProductIds.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditProductIds((prev) => prev.filter((id) => id !== sel.id))
                          }
                          className="hover:text-rose-600 ml-0.5 font-bold"
                          title="Bỏ chọn sản phẩm này"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                {editCustomServiceItems.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditCustomServiceItems((prev) => prev.filter((x) => x !== item))
                      }
                      className="hover:text-rose-600 ml-0.5 font-bold"
                      title="Xóa mục này"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Bố cục 2 cột: Cột trái chọn nhóm -> Cột phải sổ sản phẩm của nhóm */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start pt-1">
              {(() => {
                const getGroupKey = (p: ProductCatalogDto): string => {
                  if (p.categoryGroup && p.categoryGroup.trim()) return p.categoryGroup.trim();
                  if (p.category === 'MAN_HINH_LED') return 'led_screen';
                  if (p.category === 'BANG_DIEN_TU') return 'electronic_board';
                  return 'other';
                };
                const defaultLabels: Record<string, string> = {
                  led_screen: 'Màn hình LED',
                  electronic_board: 'Bảng điện tử & Hiển thị số',
                  other: 'Dịch vụ / Nhu cầu khác',
                };
                const groupMap = new Map<
                  string,
                  { groupKey: string; title: string; count: number; selectedCount: number }
                >();
                const coreOrder = ['led_screen', 'electronic_board', 'other'];
                for (const k of coreOrder) {
                  groupMap.set(k, {
                    groupKey: k,
                    title: defaultLabels[k] || k,
                    count: 0,
                    selectedCount: 0,
                  });
                }
                for (const p of products) {
                  const k = getGroupKey(p);
                  const entry = groupMap.get(k) || {
                    groupKey: k,
                    title: p.categoryGroupLabel || defaultLabels[k] || k,
                    count: 0,
                    selectedCount: 0,
                  };
                  if (p.categoryGroupLabel && p.categoryGroupLabel.trim()) {
                    entry.title = p.categoryGroupLabel.trim();
                  }
                  entry.count += 1;
                  if (editProductIds.includes(p.id)) entry.selectedCount += 1;
                  groupMap.set(k, entry);
                }
                const groupList = Array.from(groupMap.values()).filter(
                  (g) => g.count > 0 || coreOrder.includes(g.groupKey),
                );

                const filteredProducts = products.filter((p) => {
                  const q = editProductSearch.trim().toLowerCase();
                  if (q) {
                    return p.productName.toLowerCase().includes(q);
                  }
                  return getGroupKey(p) === editActiveProductGroup;
                });

                const addCustomService = () => {
                  const trimmed = editCustomServiceDraft.trim();
                  if (!trimmed) return;
                  setEditCustomServiceItems((prev) =>
                    prev.includes(trimmed) ? prev : [...prev, trimmed],
                  );
                  const khacProd = products.find((p) => p.category === 'KHAC');
                  if (khacProd) {
                    setEditProductIds((prev) =>
                      prev.includes(khacProd.id) ? prev : [...prev, khacProd.id],
                    );
                  }
                  setEditCustomServiceDraft('');
                };

                return (
                  <>
                    <div className="sm:col-span-4 flex flex-col gap-1">
                      {groupList.map((cat) => {
                        const isActive =
                          !editProductSearch.trim() && editActiveProductGroup === cat.groupKey;
                        return (
                          <button
                            key={cat.groupKey}
                            type="button"
                            onClick={() => {
                              setEditProductSearch('');
                              setEditActiveProductGroup(cat.groupKey);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs transition flex items-center justify-between gap-1.5 ${
                              isActive
                                ? 'bg-blue-50/90 text-[#1E3A8A] font-bold border-l-4 border-l-[#2563EB]'
                                : 'text-slate-700 hover:bg-slate-50 font-medium'
                            }`}
                          >
                            <span className="truncate">{cat.title}</span>
                            <span className="inline-flex items-center gap-1 shrink-0">
                              {cat.selectedCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-bold leading-none">
                                  {cat.selectedCount}
                                </span>
                              )}
                              <span className="text-[11px] text-slate-400">({cat.count})</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="sm:col-span-8 p-3 rounded-xl border border-slate-200/90 bg-slate-50/40 space-y-2.5">
                      <div className="text-[11px] text-slate-500">
                        Tick chọn nhiều sản phẩm cùng lúc (trong cùng nhóm hoặc khác nhóm).
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {filteredProducts.map((p) => {
                          const checked = editProductIds.includes(p.id);
                          const cleanName = p.productName
                            .replace(/^Khác\s*\(([^)]+)\)$/i, '$1 khác')
                            .replace(/\s*\([^)]*\)/g, '')
                            .trim();
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs cursor-pointer select-none transition ${
                                checked
                                  ? 'bg-blue-50/80 border-blue-300 text-[#1E3A8A] font-semibold'
                                  : 'bg-white border-slate-200/80 text-slate-700 hover:border-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setEditProductIds((prev) =>
                                    prev.includes(p.id)
                                      ? prev.length > 1 || editCustomServiceItems.length > 0
                                        ? prev.filter((id) => id !== p.id)
                                        : prev
                                      : [...prev, p.id],
                                  );
                                }}
                                className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                              />
                              <span className="truncate">{cleanName}</span>
                            </label>
                          );
                        })}
                      </div>

                      {(editActiveProductGroup === 'other' || editProductSearch.trim() !== '') && (
                        <div className="pt-2 border-t border-slate-200/80 flex gap-1.5">
                          <input
                            type="text"
                            value={editCustomServiceDraft}
                            onChange={(e) => setEditCustomServiceDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                addCustomService();
                              }
                            }}
                            placeholder="Nhập thêm dịch vụ / nhu cầu khác..."
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-amber-300 bg-white text-xs text-slate-800 focus:border-[#1E3A8A] outline-none"
                          />
                          <button
                            type="button"
                            onClick={addCustomService}
                            className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 transition"
                          >
                            <span>+ Thêm</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Ghi chú kích thước / cấu hình kỹ thuật
                </label>
                <input
                  type="text"
                  value={editCustomProductNote}
                  onChange={(e) => setEditCustomProductNote(e.target.value)}
                  placeholder="VD: Kích thước 4m x 2.5m, lắp hội trường..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-slate-800 text-xs focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Ghi chú tư vấn
                </label>
                <input
                  type="text"
                  value={editUpdateNote}
                  onChange={(e) => setEditUpdateNote(e.target.value)}
                  placeholder="VD: Đã gửi phương án sơ bộ qua Zalo..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-slate-800 text-xs focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
            </div>
          </div>

          {/* Thanh Lưu cố định gọn gàng */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCloseModal}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-5 rounded-xl bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{submitting ? 'Đang lưu...' : 'Lưu cập nhật'}</span>
            </button>
          </div>
        </form>
      ) : (
        /* Chế độ Chỉ xem gọn gàng (UC01 3.2) */
        <div className="space-y-3.5">
          <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2.5">
            <div className="flex items-center justify-between border-b border-indigo-100 pb-2">
              <span className="font-bold text-[#1E3A8A] text-sm">
                1. Thông tin Nguồn, Chiến dịch, Thiết bị &amp; Địa chỉ (UC01 3.2)
              </span>
              <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                Website: {selectedLead.sourceWebsite || 'Chưa xác định website'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-slate-700">
              <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                <span className="text-slate-500 block">Website tạo Lead:</span>
                <strong className="text-emerald-800">
                  {selectedLead.sourceWebsite || 'Chưa xác định website'}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                <span className="text-slate-500 block">Kênh liên hệ &amp; Cách tiếp nhận:</span>
                <strong className="text-slate-900">
                  {CONTACT_CHANNEL_LABELS[selectedLead.contactChannel]} ·{' '}
                  {selectedLead.tracking?.intakeProvider === 'gmail_sync'
                    ? `Gmail Auto-Sync${selectedLead.tracking.intakeAccountKey ? ` (${selectedLead.tracking.intakeAccountKey})` : ''}`
                    : selectedLead.tracking?.intakeProvider === 'website_webhook'
                      ? 'Website Webhook'
                      : selectedLead.tracking?.intakeProvider === 'google_lead_form'
                        ? 'Google Lead Form'
                        : 'Nhập tay'}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                <span className="text-slate-500 block">Nguồn Marketing / Chiến dịch:</span>
                <strong className="text-[#1E3A8A]">
                  {selectedLead.tracking?.marketingSource || 'Chưa xác định'}
                  {selectedLead.tracking?.campaignName || selectedLead.tracking?.utmCampaign
                    ? ` · ${selectedLead.tracking?.campaignName || selectedLead.tracking?.utmCampaign}`
                    : ''}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200/80 sm:col-span-2">
                <span className="text-slate-500 block">Trang gửi yêu cầu (URL) &amp; GCLID:</span>
                <strong className="font-mono text-slate-800 break-all">
                  {selectedLead.tracking?.landingPageUrl || 'Chưa ghi nhận URL trang gửi'}
                  {selectedLead.tracking?.gclid ? ` · GCLID: ${selectedLead.tracking.gclid}` : ''}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                <span className="text-slate-500 block">Thời gian khách liên hệ:</span>
                <strong className="font-mono text-slate-900">
                  {new Date(selectedLead.contactedAt).toLocaleString('vi-VN')}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200/80 sm:col-span-3">
                <span className="text-slate-500 block">Thiết bị &amp; Khu vực địa lý:</span>
                <strong className="text-slate-900">
                  {selectedLead.tracking?.deviceType || 'Mọi thiết bị'} ·{' '}
                  {formatLeadLocationLabel(selectedLead)}
                </strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-slate-900 text-sm">Hồ sơ khách hàng</span>
                <span className="font-mono text-slate-400 text-xs">
                  {new Date(selectedLead.contactedAt).toLocaleDateString('vi-VN')}
                </span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Số điện thoại:</span>
                  <span className="font-mono font-bold text-[#1E3A8A]">{selectedLead.phone}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Người liên hệ:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedLead.contactName || 'Chưa cập nhật'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Đơn vị / Công ty:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedLead.companyName || 'Chưa cập nhật'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Tên dự án:</span>
                  <span className="font-semibold text-[#1E3A8A]">
                    {selectedLead.projectName || 'Chưa có'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Địa chỉ lắp đặt:</span>
                  <span className="font-semibold text-right">
                    {formatLeadLocationLabel(selectedLead)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-slate-900 text-sm">Sản phẩm &amp; Theo dõi</span>
                {selectedHorizon.key !== 'none' && (
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${selectedHorizon.badgeClass}`}
                  >
                    {selectedHorizon.shortLabel}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedLead.products.map((p) => (
                  <span
                    key={p.id}
                    className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200/80 text-[#1E3A8A] font-medium text-xs"
                  >
                    {p.productName}
                  </span>
                ))}
              </div>
              {selectedLead.customProductNote && (
                <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200/80">
                  {selectedLead.customProductNote}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
