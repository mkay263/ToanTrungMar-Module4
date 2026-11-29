'use client';

import { useCallback, useEffect, useMemo } from 'react';
import type {
  LeadItemDto,
  PipelineStatus,
  PriceCheckAlertDto,
  SessionUserDto,
} from '@toantrung/contracts';
import { saveRouteState } from '@/core/http/route-state';
import {
  resolvePresetDatesClient,
  type StandardDatePreset,
} from '@/components/common/StandardDateRangeDropdown';
import {
  buildLeadsFraudIndex,
  evaluateLeadFraudCriteria,
  extractScheduledFollowUpDate,
  getB2bFollowUpHorizon,
  type B2bFollowUpHorizonKey,
  type FraudEvaluationResult,
} from '../leads-helpers';

export interface UseLeadsDerivedAnalyticsParams {
  leads: LeadItemDto[];
  priceCheckAlerts: PriceCheckAlertDto[];
  user: SessionUserDto | null;
  slaUnreceivedHours: number;
  slaStagnantDays: number;
  dateRangePreset: StandardDatePreset;
  customStartDate: string;
  customEndDate: string;
  statusFilter: string;
  sourceWebsiteFilter: string;
  specialAlertFilter: 'none' | 'all_alerts' | 'active_dup' | 'won_returning' | 'lost_returning' | 'spam_probe';
  reminderFilter: 'none' | 'all_reminders' | 'unreceived' | 'stagnant_3d' | 'quote_unresponded' | 'scheduled_due';
  missingProductOnly: boolean;
  overdueOnly: boolean;
  unreceivedOnly: boolean;
  validOnly: boolean;
  includeSpam: boolean;
  salesIdFilter: string;
  productIdFilter: string;
  b2bHorizonFilter: string;
  searchQuery: string;
  pageSize: number;
  currentPage: number;
  setCurrentPage: (p: number) => void;
  urlFiltersHydrated: boolean;
  viewMode: 'table' | 'kanban' | 'reminders';
  scope?: unknown;
}

export function useLeadsDerivedAnalytics(params: UseLeadsDerivedAnalyticsParams) {
  const {
    leads,
    priceCheckAlerts,
    user,
    slaUnreceivedHours,
    slaStagnantDays,
    dateRangePreset,
    customStartDate,
    customEndDate,
    statusFilter,
    sourceWebsiteFilter,
    specialAlertFilter,
    reminderFilter,
    missingProductOnly,
    overdueOnly,
    unreceivedOnly,
    validOnly,
    includeSpam,
    salesIdFilter,
    productIdFilter,
    b2bHorizonFilter,
    searchQuery,
    pageSize,
    currentPage,
    setCurrentPage,
    urlFiltersHydrated,
    viewMode,
  } = params;

  const fraudByLeadId = useMemo(() => {
    const index = buildLeadsFraudIndex(leads, priceCheckAlerts);
    const map = new Map<number, FraudEvaluationResult>();
    for (const l of leads) {
      map.set(l.id, evaluateLeadFraudCriteria(l, leads, priceCheckAlerts, index));
    }
    return map;
  }, [leads, priceCheckAlerts]);

  const classifyLeadAlertBucket = useCallback(
    (
      l: LeadItemDto,
    ): 'none' | 'active_dup' | 'won_returning' | 'lost_returning' | 'spam_probe' => {
      const fraud = fraudByLeadId.get(l.id);
      if (!fraud) return 'none';
      if (
        l.spamStatus !== 'NONE' ||
        fraud.hasBlacklistedOrSpam ||
        fraud.hasPriceProbeBehavior ||
        l.hasMissingSubjectContent ||
        l.needsManagerAttention
      ) {
        return 'spam_probe';
      }
      if (
        fraud.duplicateScenario === 'SCENARIO_1_ACTIVE_DUP' ||
        fraud.duplicateScenario === 'SCENARIO_3_MULTI_CONTRACTOR'
      ) {
        return 'active_dup';
      }
      if (fraud.duplicateScenario === 'SCENARIO_2_WON_RETURNING') {
        return 'won_returning';
      }
      if (fraud.duplicateScenario === 'SCENARIO_2_LOST_RETURNING') {
        return 'lost_returning';
      }
      return 'none';
    },
    [fraudByLeadId],
  );

  const classifyReminderCategories = useCallback(
    (l: LeadItemDto) => {
      if (l.spamStatus !== 'NONE' || l.pipelineStatus === 'won' || l.pipelineStatus === 'lost') {
        return {
          isUnreceived: false,
          unreceivedHours: 0,
          isStagnant3d: false,
          daysSinceLastActivity: 0,
          isQuoteUnresponded: false,
          quoteDays: 0,
          quoteAgeBucket: 'none' as 'none' | '1d' | '7d' | '30d',
          isScheduledDue: false,
          hasAnyReminder: false,
          urgencyLevel: 'none' as 'critical' | 'high' | 'medium' | 'none',
          primaryBadgeText: '',
          primaryActionHint: '',
          suggestedZaloScript: '',
        };
      }

      const now = Date.now();
      const contactedMs = new Date(l.contactedAt).getTime();
      const unreceivedHours = Math.max(0, (now - contactedMs) / (1000 * 60 * 60));

      // 1. Chưa tiếp nhận: Lead mới quá hạn / chưa xác nhận tiếp nhận
      const isUnreceived =
        l.pipelineStatus === 'new_lead' &&
        !l.receivedConfirmedAt &&
        unreceivedHours >= Math.max(0, slaUnreceivedHours - 1.9);

      // 2. Lead đứng yên: Đang mở (new_lead / quoting) và > slaStagnantDays ngày không có hoạt động mới
      const latestActivityMs =
        l.activities && l.activities.length > 0
          ? Math.max(...l.activities.map((a) => new Date(a.createdAt).getTime()))
          : contactedMs;
      const daysSinceLastActivity = Math.max(0, (now - latestActivityMs) / (1000 * 60 * 60 * 24));
      const isStagnant3d =
        (l.pipelineStatus === 'new_lead' || l.pipelineStatus === 'quoting') &&
        daysSinceLastActivity >= slaStagnantDays;

      // 3. Báo giá chưa phản hồi: Đã gửi báo giá nhưng chưa phản hồi (1 ngày, 1 tuần, > 1 tháng)
      const isQuoteUnresponded = l.pipelineStatus === 'quote_sent' && !l.quoteRespondedAt;
      let quoteAgeBucket: 'none' | '1d' | '7d' | '30d' = 'none';
      let quoteDays = 0;
      if (isQuoteUnresponded) {
        const sentMs = l.quoteSentAt ? new Date(l.quoteSentAt).getTime() : contactedMs;
        quoteDays = Math.max(1, (now - sentMs) / (1000 * 60 * 60 * 24));
        if (quoteDays >= 30) quoteAgeBucket = '30d';
        else if (quoteDays >= 7 || l.isQuoteOverdue7Days) quoteAgeBucket = '7d';
        else quoteAgeBucket = '1d';
      }

      // 4. Đến lịch hẹn: Có lịch chăm sóc B2B / ngày hẹn nhắc lại
      const schedDate = extractScheduledFollowUpDate(l.customProductNote || '');
      const horizon = getB2bFollowUpHorizon(l);
      const isScheduledDue = Boolean(schedDate) || horizon.key !== 'none';

      const hasAnyReminder = isUnreceived || isStagnant3d || isQuoteUnresponded || isScheduledDue;

      let urgencyLevel: 'critical' | 'high' | 'medium' | 'none' = 'none';
      if (isUnreceived || quoteAgeBucket === '30d' || daysSinceLastActivity >= 7) {
        urgencyLevel = 'critical';
      } else if (quoteAgeBucket === '7d' || isStagnant3d) {
        urgencyLevel = 'high';
      } else if (quoteAgeBucket === '1d' || isScheduledDue) {
        urgencyLevel = 'medium';
      }

      const custName = l.contactName || l.companyName || 'Anh/Chị';
      const prodName = l.products[0]?.productName || 'hệ thống màn hình LED';
      const projName = l.projectName ? `dự án "${l.projectName}"` : `hạng mục ${prodName}`;

      let primaryBadgeText = '';
      let primaryActionHint = '';
      let suggestedZaloScript = '';

      if (isUnreceived) {
        const hrsText =
          unreceivedHours >= 24
            ? `${Math.floor(unreceivedHours / 24)} ngày`
            : `${Math.max(1, Math.round(unreceivedHours))} giờ`;
        primaryBadgeText = `🔔 Chưa tiếp nhận (${hrsText})`;
        primaryActionHint = 'Xác nhận tiếp nhận & gọi tư vấn khách ngay';
        suggestedZaloScript = `Dạ chào ${custName}, em bên Toàn Trung LED đã nhận được thông tin cần tư vấn ${projName}. Em xin phép kết nối hỗ trợ báo giá & phương án kỹ thuật cho mình ngay ạ!`;
      } else if (isQuoteUnresponded) {
        const dInt = Math.max(1, Math.floor(quoteDays));
        if (quoteAgeBucket === '30d') {
          primaryBadgeText = `📨 Báo giá > 30 ngày (${dInt} ngày)`;
          primaryActionHint = 'Đánh thức dự án dài hạn · Hỏi lịch triển khai mới';
          suggestedZaloScript = `Chào ${custName}, bên Toàn Trung LED xin phép hỏi thăm tiến độ ${projName} bên mình đã có kế hoạch khởi công trong giai đoạn tới chưa ạ? Nếu cần cập nhật lại cấu hình hoặc ưu đãi giá mới nhất em gửi lại mình nhé!`;
        } else if (quoteAgeBucket === '7d') {
          primaryBadgeText = `📨 Báo giá 7 ngày chưa PH (${dInt} ngày)`;
          primaryActionHint = 'Hỏi kết quả duyệt ngân sách & phương án kỹ thuật';
          suggestedZaloScript = `Dạ chào ${custName}, tuần trước em có gửi bảng báo giá ${projName}. Không biết bên mình đã xem qua phương án kỹ thuật và trình duyệt ngân sách thuận lợi chưa, có cần em điều chỉnh cấu hình nào không ạ?`;
        } else {
          primaryBadgeText = `📨 Báo giá 24h chưa PH`;
          primaryActionHint = 'Xác nhận khách đã mở được file báo giá & CAD';
          suggestedZaloScript = `Dạ chào ${custName}, em đã gửi bảng báo giá chi tiết cho ${projName}. Anh/Chị kiểm tra giúp em xem đã mở được file chưa và có điểm nào cần em giải thích thêm về thông số kỹ thuật không ạ?`;
        }
      } else if (isStagnant3d) {
        const dInt = Math.max(slaStagnantDays, Math.floor(daysSinceLastActivity));
        primaryBadgeText = `⏳ Đứng yên ${dInt} ngày`;
        primaryActionHint =
          l.pipelineStatus === 'quoting'
            ? 'Hoàn tất khảo sát / gửi báo giá ngay'
            : 'Cập nhật kết quả liên hệ & đẩy sang soạn báo giá';
        suggestedZaloScript = `Dạ chào ${custName}, em bên Toàn Trung LED xin phép cập nhật thêm thông tin kích thước mặt bằng cho ${projName} để bộ phận kỹ thuật lên phương án và báo giá chuẩn nhất gửi mình hôm nay ạ!`;
      } else if (isScheduledDue) {
        primaryBadgeText = `📅 Hẹn chăm sóc: ${horizon.shortLabel}`;
        primaryActionHint = 'Theo dõi đúng lịch hẹn dự án B2B';
        suggestedZaloScript = `Dạ chào ${custName}, theo lịch hẹn trao đổi về ${projName}, em xin phép nhắn hỏi thăm tiến độ hiện tại của bên mình để Toàn Trung chuẩn bị phương án hỗ trợ kịp thời ạ!`;
      }

      return {
        isUnreceived,
        unreceivedHours,
        isStagnant3d,
        daysSinceLastActivity,
        isQuoteUnresponded,
        quoteDays,
        quoteAgeBucket,
        isScheduledDue,
        hasAnyReminder,
        urgencyLevel,
        primaryBadgeText,
        primaryActionHint,
        suggestedZaloScript,
      };
    },
    [slaUnreceivedHours, slaStagnantDays],
  );

  // C04: Đồng bộ múi giờ Asia/Ho_Chi_Minh và mốc thời gian leads.createdAt để khớp 100% số liệu với Tổng quan và Báo cáo
  const timeFilteredLeads = useMemo(() => {
    if (dateRangePreset === 'ALL' && !customStartDate && !customEndDate) {
      return leads;
    }
    const fmtVn = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const todayStr = fmtVn.format(new Date());
    const todayNoon = new Date(`${todayStr}T12:00:00+07:00`);
    const shiftStr = (daysBack: number) =>
      fmtVn.format(new Date(todayNoon.getTime() - daysBack * 24 * 60 * 60 * 1000));

    return leads.filter((l) => {
      const leadDateStr = fmtVn.format(new Date(l.createdAt || l.contactedAt));
      if (dateRangePreset === 'TODAY') {
        return leadDateStr === todayStr;
      }
      if (dateRangePreset === 'YESTERDAY') {
        return leadDateStr === shiftStr(1);
      }
      if (dateRangePreset === '7D') {
        return leadDateStr >= shiftStr(6) && leadDateStr <= todayStr;
      }
      if (dateRangePreset === '30D') {
        return leadDateStr >= shiftStr(29) && leadDateStr <= todayStr;
      }
      if (dateRangePreset === '90D') {
        return leadDateStr >= shiftStr(89) && leadDateStr <= todayStr;
      }
      if (dateRangePreset === 'THIS_MONTH') {
        return leadDateStr.slice(0, 7) === todayStr.slice(0, 7);
      }
      if (customStartDate && leadDateStr < customStartDate) return false;
      if (customEndDate && leadDateStr > customEndDate) return false;
      return true;
    });
  }, [leads, dateRangePreset, customStartDate, customEndDate]);

  const reminderStats = useMemo(() => {
    let unreceived = 0;
    let stagnant3d = 0;
    let quoteUnresponded = 0;
    let quote1d = 0;
    let quote7d = 0;
    let quote30d = 0;
    let scheduledDue = 0;
    let totalLeadsWithReminder = 0;

    for (const l of timeFilteredLeads) {
      const r = classifyReminderCategories(l);
      if (r.isUnreceived) unreceived += 1;
      if (r.isStagnant3d) stagnant3d += 1;
      if (r.isQuoteUnresponded) {
        quoteUnresponded += 1;
        if (r.quoteAgeBucket === '1d') quote1d += 1;
        else if (r.quoteAgeBucket === '7d') quote7d += 1;
        else if (r.quoteAgeBucket === '30d') quote30d += 1;
      }
      if (r.isScheduledDue) scheduledDue += 1;
      if (r.hasAnyReminder) totalLeadsWithReminder += 1;
    }

    return {
      unreceived,
      stagnant3d,
      quoteUnresponded,
      quote1d,
      quote7d,
      quote30d,
      scheduledDue,
      totalLeadsWithReminder,
    };
  }, [timeFilteredLeads, classifyReminderCategories]);

  const salesSlaStats = useMemo(() => {
    const map = new Map<
      number,
      {
        salesId: number;
        salesName: string;
        totalActive: number;
        unreceivedCount: number;
        stagnantCount: number;
        quotePendingCount: number;
        reminderTotal: number;
        slaCompliancePct: number;
      }
    >();

    for (const l of timeFilteredLeads) {
      if (l.spamStatus !== 'NONE' || l.pipelineStatus === 'won' || l.pipelineStatus === 'lost') {
        continue;
      }
      const sid = l.assignedSalesId || 0;
      const sname = l.assignedSalesName || 'Chưa giao Sales';
      const entry = map.get(sid) || {
        salesId: sid,
        salesName: sname,
        totalActive: 0,
        unreceivedCount: 0,
        stagnantCount: 0,
        quotePendingCount: 0,
        reminderTotal: 0,
        slaCompliancePct: 100,
      };
      entry.totalActive += 1;
      const r = classifyReminderCategories(l);
      if (r.isUnreceived) entry.unreceivedCount += 1;
      if (r.isStagnant3d) entry.stagnantCount += 1;
      if (r.isQuoteUnresponded) entry.quotePendingCount += 1;
      if (r.hasAnyReminder) entry.reminderTotal += 1;
      entry.slaCompliancePct =
        entry.totalActive > 0
          ? Math.max(
              0,
              Math.round(((entry.totalActive - entry.reminderTotal) / entry.totalActive) * 100),
            )
          : 100;
      map.set(sid, entry);
    }

    return Array.from(map.values()).sort((a, b) => b.reminderTotal - a.reminderTotal);
  }, [timeFilteredLeads, classifyReminderCategories]);

  const displayedLeads = useMemo(() => {
    let list = timeFilteredLeads;
    if (reminderFilter !== 'none') {
      list = list.filter((l) => {
        const r = classifyReminderCategories(l);
        if (reminderFilter === 'all_reminders') return r.hasAnyReminder;
        if (reminderFilter === 'unreceived') return r.isUnreceived;
        if (reminderFilter === 'stagnant_3d') return r.isStagnant3d;
        if (reminderFilter === 'quote_unresponded') return r.isQuoteUnresponded;
        if (reminderFilter === 'scheduled_due') return r.isScheduledDue;
        return r.hasAnyReminder;
      });
    } else if (specialAlertFilter !== 'none') {
      list = list.filter((l) => {
        const bucket = classifyLeadAlertBucket(l);
        if (bucket === 'none') return false;
        if (specialAlertFilter === 'all_alerts') return true;
        return bucket === specialAlertFilter;
      });
    } else {
      // Ở chế độ Tổng Lead Hợp Lệ và các cột 1..5: Chỉ hiển thị Lead hợp lệ (loại trừ Spam để khớp 100% với số trên thẻ KPI)
      list = list.filter((l) => l.spamStatus === 'NONE');
      if (statusFilter !== 'all') {
        list = list.filter((l) => l.pipelineStatus === statusFilter);
      }
    }
    if (validOnly) {
      list = list.filter((l) => l.spamStatus === 'NONE');
    }
    if (salesIdFilter !== 'all') {
      if (salesIdFilter === 'unassigned') {
        list = list.filter((l) => !l.assignedSalesId);
      } else {
        list = list.filter((l) => String(l.assignedSalesId ?? '') === salesIdFilter);
      }
    }
    if (productIdFilter !== 'all') {
      list = list.filter((l) => l.products.some((p) => String(p.id) === productIdFilter));
    }
    if (overdueOnly) {
      list = list.filter((l) => l.isQuoteOverdue7Days && l.spamStatus === 'NONE');
    }
    if (unreceivedOnly) {
      list = list.filter(
        (l) => l.pipelineStatus === 'new_lead' && !l.receivedConfirmedAt && l.spamStatus === 'NONE',
      );
    }
    if (missingProductOnly) {
      list = list.filter((l) => l.products.length === 0);
    }
    if (sourceWebsiteFilter !== 'all') {
      if (sourceWebsiteFilter === '__unresolved__') {
        list = list.filter((l) => !l.sourceWebsite || !l.sourceWebsite.trim());
      } else {
        list = list.filter(
          (l) => (l.sourceWebsite || '').trim().toLowerCase() === sourceWebsiteFilter.toLowerCase(),
        );
      }
    }
    if (b2bHorizonFilter !== 'all') {
      list = list.filter((l) => {
        if (l.spamStatus !== 'NONE') return false;
        const horizon = getB2bFollowUpHorizon(l);
        if (b2bHorizonFilter === 'any_long_cycle') {
          return (
            horizon.key === 'remind_7_14d' ||
            horizon.key === 'monthly_15_45d' ||
            horizon.key === 'longterm_next_year'
          );
        }
        return horizon.key === b2bHorizonFilter;
      });
    }
    // Scoped search strictly inside the currently selected Lead sub-section / tab
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const qDigits = q.replace(/\D/g, '');
      list = list.filter((l) => {
        const haystack = [
          l.leadCode,
          l.phone,
          l.contactName,
          l.companyName,
          l.projectName,
          l.email,
          l.hcmDistrict,
          l.province,
          l.installationAddress,
          l.assignedSalesName,
          l.selfReportedSource,
          l.tracking?.marketingSource,
          l.customProductNote,
          l.initialNote,
          l.lostReason,
          l.reopenReason,
          ...l.products.map((p) => p.productName),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (haystack.includes(q)) return true;
        if (qDigits.length >= 3 && l.phone.replace(/\D/g, '').includes(qDigits)) return true;
        return false;
      });
    }
    return list;
  }, [
    timeFilteredLeads,
    classifyReminderCategories,
    reminderFilter,
    classifyLeadAlertBucket,
    specialAlertFilter,
    statusFilter,
    overdueOnly,
    unreceivedOnly,
    validOnly,
    salesIdFilter,
    productIdFilter,
    sourceWebsiteFilter,
    missingProductOnly,
    b2bHorizonFilter,
    searchQuery,
  ]);

  const totalFilteredCount = displayedLeads.length;
  const totalPages = Math.max(1, Math.ceil(displayedLeads.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  // C06: Khi dữ liệu hoặc bộ lọc thay đổi làm trang hiện tại không còn hợp lệ -> chuyển rõ ràng về trang hợp lệ gần nhất
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const hasAnyActiveFilter = useMemo(
    () =>
      statusFilter !== 'all' ||
      sourceWebsiteFilter !== 'all' ||
      dateRangePreset !== 'ALL' ||
      specialAlertFilter !== 'none' ||
      reminderFilter !== 'none' ||
      missingProductOnly ||
      overdueOnly ||
      unreceivedOnly ||
      validOnly ||
      salesIdFilter !== 'all' ||
      productIdFilter !== 'all' ||
      b2bHorizonFilter !== 'all' ||
      Boolean(searchQuery.trim()),
    [
      statusFilter,
      sourceWebsiteFilter,
      dateRangePreset,
      specialAlertFilter,
      reminderFilter,
      missingProductOnly,
      overdueOnly,
      unreceivedOnly,
      validOnly,
      salesIdFilter,
      productIdFilter,
      b2bHorizonFilter,
      searchQuery,
    ],
  );


  // C06: Đồng bộ trạng thái bộ lọc, chế độ xem và trang hiện tại lên URL để giữ nguyên ngữ cảnh khi quay lại
  useEffect(() => {
    if (typeof window === 'undefined' || !urlFiltersHydrated) return;
    const url = new URL(window.location.href);
    if (statusFilter !== 'all') url.searchParams.set('status', statusFilter);
    else url.searchParams.delete('status');

    if (sourceWebsiteFilter !== 'all' && sourceWebsiteFilter !== '__unresolved__') {
      url.searchParams.set('websiteId', sourceWebsiteFilter);
      url.searchParams.delete('missingWebsite');
    } else if (sourceWebsiteFilter === '__unresolved__') {
      url.searchParams.delete('websiteId');
      url.searchParams.set('missingWebsite', '1');
    } else {
      url.searchParams.delete('websiteId');
      url.searchParams.delete('missingWebsite');
    }

    if (dateRangePreset !== 'ALL') {
      url.searchParams.set('preset', dateRangePreset);
      if (dateRangePreset === 'CUSTOM' && customStartDate && customEndDate) {
        url.searchParams.set('from', customStartDate);
        url.searchParams.set('to', customEndDate);
      } else {
        url.searchParams.delete('from');
        url.searchParams.delete('to');
      }
    } else {
      url.searchParams.delete('preset');
      url.searchParams.delete('from');
      url.searchParams.delete('to');
    }

    if (salesIdFilter !== 'all') url.searchParams.set('salesId', salesIdFilter);
    else url.searchParams.delete('salesId');

    if (productIdFilter !== 'all') url.searchParams.set('productId', productIdFilter);
    else url.searchParams.delete('productId');

    if (validOnly) url.searchParams.set('validOnly', '1');
    else url.searchParams.delete('validOnly');

    if (overdueOnly) url.searchParams.set('overdueOnly', 'true');
    else {
      url.searchParams.delete('overdueOnly');
      url.searchParams.delete('overdue');
    }

    if (unreceivedOnly) url.searchParams.set('unreceived', '1');
    else url.searchParams.delete('unreceived');

    if (specialAlertFilter !== 'none') url.searchParams.set('needsReview', '1');
    else url.searchParams.delete('needsReview');

    if (missingProductOnly) url.searchParams.set('missingProduct', '1');
    else url.searchParams.delete('missingProduct');

    if (viewMode === 'kanban') url.searchParams.set('view', 'kanban');
    else url.searchParams.delete('view');

    if (safePage > 1) url.searchParams.set('page', String(safePage));
    else url.searchParams.delete('page');

    window.history.replaceState({}, '', url.toString());
    saveRouteState('leads', {
      statusFilter,
      sourceWebsiteFilter,
      dateRangePreset,
      customStartDate,
      customEndDate,
      salesIdFilter,
      productIdFilter,
      validOnly,
      includeSpam,
      viewMode,
      currentPage: safePage,
    });
  }, [
    urlFiltersHydrated,
    statusFilter,
    sourceWebsiteFilter,
    dateRangePreset,
    customStartDate,
    customEndDate,
    salesIdFilter,
    productIdFilter,
    validOnly,
    includeSpam,
    overdueOnly,
    unreceivedOnly,
    specialAlertFilter,
    missingProductOnly,
    viewMode,
    safePage,
  ]);


  const paginatedLeads = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return displayedLeads.slice(start, start + pageSize);
  }, [displayedLeads, safePage, pageSize]);

  const overdueCount = useMemo(
    () => timeFilteredLeads.filter((l) => l.isQuoteOverdue7Days && l.spamStatus === 'NONE').length,
    [timeFilteredLeads],
  );

  const unreceivedCount = useMemo(
    () =>
      timeFilteredLeads.filter(
        (l) => l.pipelineStatus === 'new_lead' && !l.receivedConfirmedAt && l.spamStatus === 'NONE',
      ).length,
    [timeFilteredLeads],
  );

  const b2bSummaryCounts = useMemo(() => {
    const valid = timeFilteredLeads.filter((l) => l.spamStatus === 'NONE');
    const spamExcludedCount = timeFilteredLeads.length - valid.length;
    let newLeadCount = 0;
    let quotingCount = 0;
    let quoteSentCount = 0;
    let wonCount = 0;
    let lostCount = 0;

    let activeDupCount = 0;
    let wonReturningCount = 0;
    let lostReturningCount = 0;
    let spamProbeCount = 0;
    let alertAllCount = 0;

    for (const l of valid) {
      if (l.pipelineStatus === 'new_lead') newLeadCount += 1;
      if (l.pipelineStatus === 'quoting') quotingCount += 1;
      if (l.pipelineStatus === 'quote_sent') quoteSentCount += 1;
      if (l.pipelineStatus === 'won') wonCount += 1;
      if (l.pipelineStatus === 'lost') lostCount += 1;
    }

    for (const l of timeFilteredLeads) {
      const bucket = classifyLeadAlertBucket(l);
      if (bucket === 'active_dup') activeDupCount += 1;
      else if (bucket === 'won_returning') wonReturningCount += 1;
      else if (bucket === 'lost_returning') lostReturningCount += 1;
      else if (bucket === 'spam_probe') spamProbeCount += 1;

      if (bucket !== 'none') {
        alertAllCount += 1;
      }
    }

    return {
      validTotal: valid.length,
      spamExcludedCount,
      newLeadCount,
      quotingCount,
      quoteSentCount,
      wonCount,
      lostCount,
      activeDupCount,
      wonReturningCount,
      lostReturningCount,
      returningTotalCount: wonReturningCount + lostReturningCount,
      spamProbeCount,
      alertAllCount,
    };
  }, [timeFilteredLeads, classifyLeadAlertBucket]);

  const exportHref = useMemo(() => {
    const qs = new URLSearchParams();
    if (statusFilter !== 'all') qs.set('status', statusFilter);
    if (sourceWebsiteFilter !== 'all') qs.set('sourceWebsite', sourceWebsiteFilter);
    if (searchQuery.trim()) qs.set('search', searchQuery.trim());
    if (validOnly) qs.set('validOnly', '1');
    else if (specialAlertFilter !== 'none') qs.set('includeSpam', 'true');
    if (overdueOnly) qs.set('overdueOnly', 'true');
    if (unreceivedOnly) qs.set('unreceived', '1');
    if (missingProductOnly) qs.set('missingProduct', '1');
    if (salesIdFilter !== 'all') qs.set('salesId', salesIdFilter);
    if (productIdFilter !== 'all') qs.set('productId', productIdFilter);
    const bounds = resolvePresetDatesClient(dateRangePreset, customStartDate, customEndDate);
    if (bounds) {
      qs.set('fromDate', bounds.startDate);
      qs.set('toDate', bounds.endDate);
    }
    const queryStr = qs.toString();
    return queryStr ? `/api/v1/leads/export?${queryStr}` : '/api/v1/leads/export';
  }, [
    statusFilter,
    sourceWebsiteFilter,
    searchQuery,
    validOnly,
    specialAlertFilter,
    overdueOnly,
    unreceivedOnly,
    missingProductOnly,
    salesIdFilter,
    productIdFilter,
    dateRangePreset,
    customStartDate,
    customEndDate,
  ]);


  const pendingTransferredToMeLeads = useMemo(() => {
    if (!user) return [];
    return leads.filter((l) => {
      if (l.spamStatus !== 'NONE' || l.assignedSalesId !== user.id) return false;
      if (l.pipelineStatus === 'won' || l.pipelineStatus === 'lost') return false;
      if (!l.receivedConfirmedAt) return true;
      const acts = l.activities || [];
      const transferAct = acts.find(
        (a) => a.actionType === 'reassign_sales' || a.actionType === 'auto_reassign',
      );
      if (!transferAct) return false;
      const transferMs = new Date(transferAct.createdAt).getTime();
      const confirmedMs = new Date(l.receivedConfirmedAt).getTime();
      const hasConfirmActAfter = acts.some(
        (a) => a.actionType === 'confirm_receive' && new Date(a.createdAt).getTime() >= transferMs,
      );
      return !hasConfirmActAfter && transferMs > confirmedMs;
    });
  }, [leads, user]);

  // Chiều đi (Người chuyển): Lead mình đã bàn giao cho NVKD khác nhưng họ CHƯA bấm xác nhận tiếp nhận
  const pendingTransferredByMeLeads = useMemo(() => {
    if (!user) return [];
    return leads.filter((l) => {
      if (l.spamStatus !== 'NONE' || l.assignedSalesId === user.id) return false;
      if (l.pipelineStatus === 'won' || l.pipelineStatus === 'lost') return false;
      if (l.receivedConfirmedAt) return false;
      const acts = l.activities || [];
      const transferAct = acts.find(
        (a) =>
          a.actionType === 'reassign_sales' &&
          (a.actorName === user.fullName || a.fromSalesName === user.fullName),
      );
      return Boolean(transferAct);
    });
  }, [leads, user]);


  return {
    fraudByLeadId,
    classifyLeadAlertBucket,
    classifyReminderCategories,
    timeFilteredLeads,
    reminderStats,
    salesSlaStats,
    displayedLeads,
    totalFilteredCount,
    totalPages,
    safePage,
    hasAnyActiveFilter,
    paginatedLeads,
    overdueCount,
    unreceivedCount,
    b2bSummaryCounts,
    exportHref,
    pendingTransferredToMeLeads,
    pendingTransferredByMeLeads,
  };
}
