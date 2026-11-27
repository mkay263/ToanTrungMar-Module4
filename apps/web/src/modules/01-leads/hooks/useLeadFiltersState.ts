'use client';

import { useEffect, useRef, useState } from 'react';
import { PIPELINE_STATUSES, type PipelineStatus } from '@toantrung/contracts';
import { loadRouteState, saveRouteState } from '@/core/http/route-state';
import type { StandardDatePreset } from '@/components/common/StandardDateRangeDropdown';
import { normalizeWebsiteFilterParam } from '../leads-helpers';

/**
 * Manages M01 Leads list filters, pagination, view mode, reminder/SLA filters,
 * URL query synchronization, and global topbar search events.
 */
export function useLeadFiltersState(params: {
  userEmail?: string | null;
  leadsCount: number;
  onQuickActionCreateLead?: () => void;
  onQuickActionLedSpec?: () => void;
}) {
  const { userEmail, leadsCount, onQuickActionCreateLead, onQuickActionLedSpec } = params;

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [missingProductOnly, setMissingProductOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'split' | 'reminders'>('table');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [specialAlertFilter, setSpecialAlertFilter] = useState<
    'none' | 'all_alerts' | 'active_dup' | 'won_returning' | 'lost_returning' | 'spam_probe'
  >('none');
  const [reminderFilter, setReminderFilter] = useState<
    'none' | 'all_reminders' | 'unreceived' | 'stagnant_3d' | 'quote_unresponded' | 'scheduled_due'
  >('none');
  const [highlightTableReminders, setHighlightTableReminders] = useState<boolean>(true);
  const [slaUnreceivedHours, setSlaUnreceivedHours] = useState<number>(2);
  const [slaStagnantDays, setSlaStagnantDays] = useState<number>(3);
  const [showSlaRuleSettings, setShowSlaRuleSettings] = useState<boolean>(false);
  const [reminderSalesFilterId, setReminderSalesFilterId] = useState<number | 'all'>('all');
  const [reminderQuoteCycleFilter, setReminderQuoteCycleFilter] = useState<
    'all' | '1d' | '7d' | '30d'
  >('all');
  const [dateRangePreset, setDateRangePreset] = useState<StandardDatePreset>('ALL');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [showDateDropdown, setShowDateDropdown] = useState(false);
  const [b2bHorizonFilter, setB2bHorizonFilter] = useState<string>('all');
  const [sourceWebsiteFilter, setSourceWebsiteFilter] = useState<string>('all');
  const [salesIdFilter, setSalesIdFilter] = useState<string>('all');
  const [productIdFilter, setProductIdFilter] = useState<string>('all');
  const [validOnly, setValidOnly] = useState<boolean>(false);
  const [urlFiltersHydrated, setUrlFiltersHydrated] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [includeSpam, setIncludeSpam] = useState(true);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [unreceivedOnly, setUnreceivedOnly] = useState(false);
  const [showOptionalColumns, setShowOptionalColumns] = useState(false);

  const prevSearchQueryRef = useRef<string>('');
  const scrollRestoredRef = useRef<boolean>(false);

  // Hydrate initial filters from URL query params or persisted route state
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const rawSt = urlParams.get('status')?.trim().toLowerCase();
    const mappedSt = rawSt === 'new_info' ? 'new_lead' : rawSt;
    if (mappedSt && (mappedSt === 'all' || PIPELINE_STATUSES.includes(mappedSt as PipelineStatus))) {
      setStatusFilter(mappedSt);
    }
    const webParam = urlParams.get('websiteId') || urlParams.get('sourceWebsite');
    if (webParam && webParam.trim()) {
      setSourceWebsiteFilter(normalizeWebsiteFilterParam(webParam));
    }
    if (urlParams.get('missingWebsite') === '1') {
      setSourceWebsiteFilter('__unresolved__');
    }
    const salesParam = urlParams.get('salesId')?.trim();
    if (salesParam && salesParam !== 'all') {
      setSalesIdFilter(salesParam === '0' ? 'unassigned' : salesParam);
    }
    const productParam = urlParams.get('productId')?.trim();
    if (productParam && productParam !== 'all') {
      if (productParam === 'unclassified' || productParam === '0') {
        setMissingProductOnly(true);
      } else {
        setProductIdFilter(productParam);
      }
    }
    if (urlParams.get('missingProduct') === '1') {
      setMissingProductOnly(true);
    }
    if (urlParams.get('needsReview') === '1') {
      setSpecialAlertFilter('all_alerts');
    }
    if (urlParams.get('quality')?.toUpperCase() === 'L2') {
      setValidOnly(true);
      setIncludeSpam(false);
    }
    const presetParam = urlParams.get('preset')?.toUpperCase();
    const fromParam = urlParams.get('from');
    const toParam = urlParams.get('to');
    if (presetParam === 'CUSTOM' && fromParam && toParam) {
      setDateRangePreset('CUSTOM');
      setCustomStartDate(fromParam);
      setCustomEndDate(toParam);
    } else if (
      presetParam &&
      ['TODAY', 'YESTERDAY', '7D', '30D', '90D', 'THIS_MONTH', 'ALL'].includes(presetParam)
    ) {
      setDateRangePreset(presetParam as StandardDatePreset);
    }
    const pageParam = Number(urlParams.get('page'));
    if (Number.isInteger(pageParam) && pageParam > 1) {
      setCurrentPage(pageParam);
    }
    if (urlParams.get('view') === 'split') setViewMode('split');
    if (urlParams.get('quickFilter') === 'overdue') setOverdueOnly(true);
    if (urlParams.get('quickAction') === 'create-lead') onQuickActionCreateLead?.();
    if (urlParams.get('quickAction') === 'led-spec') onQuickActionLedSpec?.();

    const viewParam = urlParams.get('view');
    if (viewParam === 'kanban' || viewParam === 'table') {
      setViewMode(viewParam);
    }
    const q = urlParams.get('search');
    if (q && q.trim()) {
      const trimmed = q.trim();
      setSearchQuery(trimmed);
      setDebouncedSearchQuery(trimmed);
      prevSearchQueryRef.current = trimmed;
    }
    if (urlParams.get('validOnly') === '1' || urlParams.get('validOnly') === 'true') {
      setValidOnly(true);
      setIncludeSpam(false);
    }
    if (urlParams.get('overdueOnly') === 'true' || urlParams.get('overdue') === '1') {
      setOverdueOnly(true);
      setValidOnly(true);
      setIncludeSpam(false);
    }
    if (urlParams.get('unreceived') === '1' || urlParams.get('unreceivedOnly') === 'true') {
      setUnreceivedOnly(true);
      setStatusFilter('new_lead');
      setIncludeSpam(false);
    }

    if (!urlParams.toString()) {
      const saved = loadRouteState<{
        statusFilter?: string;
        sourceWebsiteFilter?: string;
        dateRangePreset?: StandardDatePreset;
        customStartDate?: string;
        customEndDate?: string;
        salesIdFilter?: string;
        productIdFilter?: string;
        validOnly?: boolean;
        includeSpam?: boolean;
        viewMode?: 'table' | 'kanban' | 'reminders';
        currentPage?: number;
      }>('leads');
      if (saved) {
        if (saved.statusFilter) setStatusFilter(saved.statusFilter);
        if (saved.sourceWebsiteFilter) setSourceWebsiteFilter(saved.sourceWebsiteFilter);
        if (saved.dateRangePreset) setDateRangePreset(saved.dateRangePreset);
        if (saved.customStartDate) setCustomStartDate(saved.customStartDate);
        if (saved.customEndDate) setCustomEndDate(saved.customEndDate);
        if (saved.salesIdFilter) setSalesIdFilter(saved.salesIdFilter);
        if (saved.productIdFilter) setProductIdFilter(saved.productIdFilter);
        if (typeof saved.validOnly === 'boolean') setValidOnly(saved.validOnly);
        if (typeof saved.includeSpam === 'boolean') setIncludeSpam(saved.includeSpam);
        if (saved.viewMode) setViewMode(saved.viewMode);
        if (saved.currentPage && saved.currentPage > 1) setCurrentPage(saved.currentPage);
      }
    }
    setUrlFiltersHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen to canonical global search bar from WorkspaceShell topbar
  useEffect(() => {
    const handleGlobalSearch = (e: Event) => {
      const custom = e as CustomEvent<string>;
      const val = typeof custom.detail === 'string' ? custom.detail : '';
      if (userEmail && val.trim().toLowerCase() === userEmail.trim().toLowerCase()) {
        return;
      }
      setSearchQuery(val);
    };
    window.addEventListener('tt-global-search', handleGlobalSearch as EventListener);
    return () => {
      window.removeEventListener('tt-global-search', handleGlobalSearch as EventListener);
    };
  }, [userEmail]);

  // Broadcast active sub-section scope to WorkspaceShell top search bar
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let scopeLabel = 'Leads › Tổng Lead hợp lệ';
    if (reminderFilter !== 'none') {
      scopeLabel = 'Leads › Nhắc việc tự động';
    } else if (specialAlertFilter !== 'none') {
      scopeLabel = 'Leads › 6. Lưu ý (Trùng / Spam)';
    } else if (statusFilter === 'new_lead') {
      scopeLabel = 'Leads › 1. Vừa nhận thông tin';
    } else if (statusFilter === 'quoting') {
      scopeLabel = 'Leads › 2. Đang soạn báo giá';
    } else if (statusFilter === 'quote_sent') {
      scopeLabel = 'Leads › 3. Đã gửi báo giá';
    } else if (statusFilter === 'won') {
      scopeLabel = 'Leads › 4. Chốt thành công';
    } else if (statusFilter === 'lost') {
      scopeLabel = 'Leads › 5. Thất bại';
    }
    window.dispatchEvent(
      new CustomEvent('tt-search-scope-change', { detail: { label: scopeLabel } })
    );
  }, [statusFilter, specialAlertFilter, reminderFilter]);

  // Debounce search query by 200ms without resetting restored URL page on initial mount
  useEffect(() => {
    if (searchQuery === prevSearchQueryRef.current) return;
    const timer = setTimeout(() => {
      prevSearchQueryRef.current = searchQuery;
      setDebouncedSearchQuery(searchQuery);
      setCurrentPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Restore & persist scroll position on /leads
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const scroller = document.getElementById('main-workspace-content');
    if (!scroller) return;
    if (!scrollRestoredRef.current && leadsCount > 0) {
      scrollRestoredRef.current = true;
      const saved = loadRouteState<{ scrollTop?: number }>('leads_scroll');
      if (saved?.scrollTop && saved.scrollTop > 0) {
        requestAnimationFrame(() => {
          scroller.scrollTop = saved.scrollTop ?? 0;
        });
      }
    }
    return () => {
      saveRouteState('leads_scroll', { scrollTop: scroller.scrollTop });
    };
  }, [leadsCount]);

  return {
    currentPage,
    setCurrentPage,
    pageSize,
    setPageSize,
    missingProductOnly,
    setMissingProductOnly,
    viewMode,
    setViewMode,
    statusFilter,
    setStatusFilter,
    specialAlertFilter,
    setSpecialAlertFilter,
    reminderFilter,
    setReminderFilter,
    highlightTableReminders,
    setHighlightTableReminders,
    slaUnreceivedHours,
    setSlaUnreceivedHours,
    slaStagnantDays,
    setSlaStagnantDays,
    showSlaRuleSettings,
    setShowSlaRuleSettings,
    reminderSalesFilterId,
    setReminderSalesFilterId,
    reminderQuoteCycleFilter,
    setReminderQuoteCycleFilter,
    dateRangePreset,
    setDateRangePreset,
    customStartDate,
    setCustomStartDate,
    customEndDate,
    setCustomEndDate,
    showDateDropdown,
    setShowDateDropdown,
    b2bHorizonFilter,
    setB2bHorizonFilter,
    sourceWebsiteFilter,
    setSourceWebsiteFilter,
    salesIdFilter,
    setSalesIdFilter,
    productIdFilter,
    setProductIdFilter,
    validOnly,
    setValidOnly,
    urlFiltersHydrated,
    searchQuery,
    setSearchQuery,
    debouncedSearchQuery,
    setDebouncedSearchQuery,
    includeSpam,
    setIncludeSpam,
    overdueOnly,
    setOverdueOnly,
    unreceivedOnly,
    setUnreceivedOnly,
    showOptionalColumns,
    setShowOptionalColumns,
  };
}
