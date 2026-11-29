'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Crown,
  Download,
  FileText,
  Filter,
  FolderPlus,
  FolderUp,
  History,
  Info,
  Kanban,
  Layers,
  Mail,
  MapPin,
  MessageSquarePlus,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Table2,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CONTACT_CHANNEL_LABELS,
  LOST_REASONS,
  PIPELINE_STATUSES,
  PIPELINE_STATUS_LABELS,
  REASSIGN_REASONS,
  SPAM_REASONS,
  UI_VOCABULARY,
  composeLeadDistrictField,
  formatContactChannelClean,
  formatLeadLocationLabel,
  hasBaPermission,
  inferAreaTypeFromProvince,
  splitLeadDistrictField,
  type ContactChannel,
  type LeadItemDto,
  type PipelineStatus,
  type PriceCheckAlertDto,
  type ProductCatalogDto,
  type SalesAssigneeOptionDto,
} from '@toantrung/contracts';
import { apiRequest, peekApiCache, peekApiCacheEntry } from '@/core/http/client';
import { subscribeDataSync } from '@/core/http/data-sync-bus';
import { saveRouteState } from '@/core/http/route-state';
import { useSession } from '@/core/session/SessionContext';
import { useLeadFiltersState } from './hooks/useLeadFiltersState';
import { formatWaitingDuration } from '@/core/layout/WorkspaceShell';
import {
  StandardDateRangeDropdown,
  resolvePresetDatesClient,
  type StandardDatePreset,
} from '@/components/common/StandardDateRangeDropdown';

const ManualLeadModal = dynamic(
  () => import('./ManualLeadModal').then((m) => m.ManualLeadModal),
  { ssr: false },
);
const GmailSyncModal = dynamic(
  () => import('./GmailSyncModal').then((m) => m.GmailSyncModal),
  { ssr: false },
);
const ProductCatalogModal = dynamic(
  () => import('./ProductCatalogModal').then((m) => m.ProductCatalogModal),
  { ssr: false },
);
const LeadExcelImportModal = dynamic(
  () => import('./LeadExcelImportModal'),
  { ssr: false },
);
const LeadRiskAndFraudModals = dynamic(
  () => import('./LeadRiskAndFraudModals'),
  { ssr: false },
);
import { LeadSummaryAndRemindersBar } from './LeadSummaryAndRemindersBar';
import { LeadListAndKanbanView } from './LeadListAndKanbanView';
import { LeadTransferBanners } from './LeadTransferBanners';
import { useLeadsDerivedAnalytics } from './hooks/useLeadsDerivedAnalytics';
import { useLeadsSecondaryActions } from './hooks/useLeadsSecondaryActions';
const LeadDetailModal = dynamic(
  () => import('./LeadDetailModal').then((m) => m.LeadDetailModal),
  { ssr: false },
);

import {
  B2B_HORIZON_OPTIONS,
  buildLeadsFraudIndex,
  evaluateLeadFraudCriteria,
  extractScheduledFollowUpDate,
  formatCompactLeadCode,
  getB2bFollowUpHorizon,
  KANBAN_COLUMN_THEMES,
  STATUS_BADGE_STYLES,
  STATUS_ROW_ACCENTS,
  normalizeWebsiteFilterParam,
  type B2bFollowUpHorizonKey,
  type FraudEvaluationResult,
  type LeadsFraudIndex,
} from './leads-helpers';

export { B2B_HORIZON_OPTIONS, type B2bFollowUpHorizonKey } from './leads-helpers';

export function LeadsWorkspace() {
  const { user } = useSession();
  const [leads, setLeads] = useState<LeadItemDto[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const {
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
    includeSpam,
    setIncludeSpam,
    overdueOnly,
    setOverdueOnly,
    unreceivedOnly,
    setUnreceivedOnly,
    showOptionalColumns,
    setShowOptionalColumns,
  } = useLeadFiltersState({
    userEmail: user?.email,
    leadsCount: leads.length,
    onQuickActionCreateLead: () => setShowCreateModal(true),
  });

  const savedScrollTopRef = useRef<number>(0);
  const [products, setProducts] = useState<ProductCatalogDto[]>([]);
  const [salesOptions, setSalesOptions] = useState<SalesAssigneeOptionDto[]>([]);
  const [openRowMenuId, setOpenRowMenuId] = useState<number | null>(null);
  const [investigativeLead, setInvestigativeLead] = useState<LeadItemDto | null>(null);
  const [priceCheckAlerts, setPriceCheckAlerts] = useState<PriceCheckAlertDto[]>([]);
  const [showPriceAlertDirectory, setShowPriceAlertDirectory] = useState(false);
  const [alertStatusFilter, setAlertStatusFilter] = useState<'ACTIVE' | 'DISMISSED' | 'ALL'>('ACTIVE');
  const [alertSearchQuery, setAlertSearchQuery] = useState('');
  const [dismissingAlert, setDismissingAlert] = useState<PriceCheckAlertDto | null>(null);
  const [dismissAlertReason, setDismissAlertReason] = useState('');
  const [competitorPromptLead, setCompetitorPromptLead] = useState<LeadItemDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [quickReminderNotes, setQuickReminderNotes] = useState<Record<number, string>>({});
  const [collabNoteDraft, setCollabNoteDraft] = useState('');
  const [editActiveProductGroup, setEditActiveProductGroup] = useState<string>('led_screen');
  const [editProductSearch, setEditProductSearch] = useState('');
  const [isReceivingLeads, setIsReceivingLeads] = useState(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef<number>(0);
  const loadedScopeUrlRef = useRef<string>('');
  const consumedDeepLinkRef = useRef<string | null>(null);
  const populatedLeadIdRef = useRef<number | null>(null);
  const isDetailDirtyRef = useRef<boolean>(false);

  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [leadDetailTab, setLeadDetailTab] = useState<
    'info' | 'pipeline' | 'attachments' | 'activity'
  >('info');
  const [showProductCatalogModal, setShowProductCatalogModal] = useState(false);
  const [showGmailSyncModal, setShowGmailSyncModal] = useState(false);
  const [lastTransferShare, setLastTransferShare] = useState<{
    leadId: number;
    leadCode: string;
    targetSalesName: string;
    reason: string;
    label: string;
    copied?: boolean;
  } | null>(null);
  const [gmailAutoSyncLive, setGmailAutoSyncLive] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreviewRows, setImportPreviewRows] = useState<
    Array<{
      rowNumber: number;
      phone: string;
      contactName: string;
      companyName: string;
      projectName: string;
      email: string;
      source: string;
      region: string;
      address: string;
      productsText: string;
      note: string;
    }>
  >([]);
  const [importParsing, setImportParsing] = useState(false);
  const [importCommitting, setImportCommitting] = useState(false);
  const [importSkipOpenDup, setImportSkipOpenDup] = useState(true);
  const [importPastedText, setImportPastedText] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  // Keyboard shortcuts: '/' search, 'N' create lead, 'Esc' close popup (Mục 2.6)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (showCreateModal) setShowCreateModal(false);
        else if (selectedLeadId !== null) closeLeadDetail();
        return;
      }

      if (isInputFocused) return;

      if (e.key === '/') {
        e.preventDefault();
        (document.getElementById('tt-global-search-input') as HTMLInputElement | null)?.focus();
      } else if (e.key === 'n' || e.key === 'N') {
        if (user && hasBaPermission(user.roleCode, 'LEAD_CREATE')) {
          e.preventDefault();
          setShowCreateModal(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCreateModal, selectedLeadId, user]);

  // Create Lead form state
  const [createChannel, setCreateChannel] = useState<'hotline' | 'zalo' | 'email' | 'form_web'>('hotline');
  const [createPhone, setCreatePhone] = useState('');
  const [createContactName, setCreateContactName] = useState('');
  const [createCompanyName, setCreateCompanyName] = useState('');
  const [createProjectName, setCreateProjectName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createSelfSource, setCreateSelfSource] = useState('');
  const [createDistrict, setCreateDistrict] = useState<string>('');
  const [createProvince, setCreateProvince] = useState<string>('TP. Hồ Chí Minh');
  const [createAddress, setCreateAddress] = useState('');
  const [createProductIds, setCreateProductIds] = useState<number[]>([1]);
  const [createCustomProductNote, setCreateCustomProductNote] = useState('');
  const [createInitialNote, setCreateInitialNote] = useState('');
  const [tickReassignOnCreate, setTickReassignOnCreate] = useState(false);
  const [createReassignSalesId, setCreateReassignSalesId] = useState<number | ''>('');
  const [createReassignReason, setCreateReassignReason] = useState<string>(REASSIGN_REASONS[0]);
  const [submitting, setSubmitting] = useState(false);

  // Direct Inline Edit Lead form state (Tab 1: Mở chi tiết sửa trực tiếp theo phân quyền)
  const [editPhone, setEditPhone] = useState('');
  const [editContactName, setEditContactName] = useState('');
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editProjectName, setEditProjectName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editSelfSource, setEditSelfSource] = useState('');
  const [editDistrict, setEditDistrict] = useState<string>('');
  const [editWard, setEditWard] = useState<string>('');
  const [editProvince, setEditProvince] = useState<string>('TP. Hồ Chí Minh');
  const [editAddress, setEditAddress] = useState('');
  const [editProductIds, setEditProductIds] = useState<number[]>([]);
  const [editCustomServiceItems, setEditCustomServiceItems] = useState<string[]>([]);
  const [editCustomServiceDraft, setEditCustomServiceDraft] = useState('');
  const [editTickReassign, setEditTickReassign] = useState(false);
  const [editTickSuspect, setEditTickSuspect] = useState(false);
  const [editCustomProductNote, setEditCustomProductNote] = useState('');
  const [editB2bHorizon, setEditB2bHorizon] = useState<B2bFollowUpHorizonKey>('none');
  const [editFollowUpDate, setEditFollowUpDate] = useState('');
  const [editUpdateNote, setEditUpdateNote] = useState('');

  // Detail modal action states
  const [targetStatus, setTargetStatus] = useState<PipelineStatus>('quoting');
  const [statusReason, setStatusReason] = useState<string>('');
  const [statusNote, setStatusNote] = useState<string>('');
  const [markQuoteResponded, setMarkQuoteResponded] = useState(false);

  const [reassignTargetId, setReassignTargetId] = useState<number | ''>('');
  const [reassignCategory, setReassignCategory] = useState<(typeof REASSIGN_REASONS)[number]>('Bận');
  const [reassignDetail, setReassignDetail] = useState('');

  const [spamReason, setSpamReason] = useState<(typeof SPAM_REASONS)[number]>(SPAM_REASONS[0]);
  const [priceCheckReason, setPriceCheckReason] = useState('');
  const [priceCheckFile, setPriceCheckFile] = useState<File | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [attachmentType, setAttachmentType] = useState<'site_photo' | 'customer_drawing_doc' | 'other'>(
    'site_photo',
  );
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [editingAttachmentId, setEditingAttachmentId] = useState<number | null>(null);
  const [editingAttachmentName, setEditingAttachmentName] = useState<string>('');
  const [editingAttachmentType, setEditingAttachmentType] = useState<
    'site_photo' | 'customer_drawing_doc' | 'other'
  >('site_photo');
  const [editingAttachmentReplaceFile, setEditingAttachmentReplaceFile] = useState<File | null>(null);
  const [bypassPriceCheckConfirmed, setBypassPriceCheckConfirmed] = useState<boolean>(false);
  const [isLeadsPolling, setIsLeadsPolling] = useState<boolean>(false);

  const fetchLeads = useCallback(async (forceFresh = false) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++fetchSeqRef.current;

    const qs = new URLSearchParams();
    if (includeSpam && !validOnly) qs.set('includeSpam', 'true');
    const url = `/api/v1/leads?${qs.toString()}`;

    type LeadsListPayload = {
      leads: LeadItemDto[];
      totalCount?: number;
      products: ProductCatalogDto[];
      salesOptions: SalesAssigneeOptionDto[];
      priceCheckAlerts: PriceCheckAlertDto[];
      isReceivingLeads?: boolean;
    };

    const cachedEntry = !forceFresh ? peekApiCacheEntry<LeadsListPayload>(url) : null;
    if (cachedEntry) {
      loadedScopeUrlRef.current = url;
      setLeads(cachedEntry.data.leads);
      setTotalCount(cachedEntry.data.totalCount ?? cachedEntry.data.leads.length);
      setProducts(cachedEntry.data.products);
      setSalesOptions(cachedEntry.data.salesOptions);
      setPriceCheckAlerts(cachedEntry.data.priceCheckAlerts);
      if (typeof cachedEntry.data.isReceivingLeads === 'boolean') {
        setIsReceivingLeads(cachedEntry.data.isReceivingLeads);
      }
      setLoading(false);
      if (cachedEntry.isFresh) {
        return;
      }
    } else if (!forceFresh && loadedScopeUrlRef.current !== url) {
      setLeads([]);
      setLoading(true);
    }

    if (forceFresh || cachedEntry) {
      setIsLeadsPolling(true);
    }

    setErrorMsg(null);
    try {
      const data = await apiRequest<LeadsListPayload>(url, {
        signal: controller.signal,
        skipCache: forceFresh,
        onRevalidated: (fresh) => {
          if (controller.signal.aborted) return;
          loadedScopeUrlRef.current = url;
          setLeads(fresh.leads);
          setTotalCount(fresh.totalCount ?? fresh.leads.length);
          setProducts(fresh.products);
          setSalesOptions(fresh.salesOptions);
          setPriceCheckAlerts(fresh.priceCheckAlerts);
          if (typeof fresh.isReceivingLeads === 'boolean') {
            setIsReceivingLeads(fresh.isReceivingLeads);
          }
        },
      });

      if (seq !== fetchSeqRef.current || controller.signal.aborted) return;

      loadedScopeUrlRef.current = url;
      setLeads(data.leads);
      setTotalCount(data.totalCount ?? data.leads.length);
      setProducts(data.products);
      setSalesOptions(data.salesOptions);
      setPriceCheckAlerts(data.priceCheckAlerts);
      if (typeof data.isReceivingLeads === 'boolean') {
        setIsReceivingLeads(data.isReceivingLeads);
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current || controller.signal.aborted) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tải danh sách Lead.');
    } finally {
      if (seq === fetchSeqRef.current && !controller.signal.aborted) {
        setIsLeadsPolling(false);
        setLoading(false);
      }
    }
  }, [includeSpam, validOnly]);

  const gmailSyncProbeRequestedRef = useRef(false);
  useEffect(() => {
    if (!urlFiltersHydrated) return;
    // Fetch Gmail sync status lazily once after mount (cached 20s) or when modal closes
    if (gmailSyncProbeRequestedRef.current && showGmailSyncModal) return;
    gmailSyncProbeRequestedRef.current = true;
    let active = true;
    apiRequest<{
      connected: boolean;
      hasGmailScope: boolean;
      isSandboxDemo: boolean;
      serverStatus?: 'RUNNING' | 'PAUSED' | 'ERROR';
      config?: { enabled?: boolean };
    }>('/api/v1/leads/gmail-sync', { skipCache: !showGmailSyncModal && gmailAutoSyncLive })
      .then((res) => {
        if (!active) return;
        setGmailAutoSyncLive(
          Boolean(
            res.connected &&
              res.hasGmailScope &&
              !res.isSandboxDemo &&
              res.config?.enabled &&
              res.serverStatus === 'RUNNING',
          ),
        );
      })
      .catch(() => {
        // ignore status probe errors
      });
    return () => {
      active = false;
    };
  }, [urlFiltersHydrated, showGmailSyncModal, gmailAutoSyncLive]);

  useEffect(() => {
    if (!urlFiltersHydrated) return;
    let lastFetchMs = Date.now();
    void fetchLeads(false);

    const unsubscribe = subscribeDataSync(['leads', 'design', 'tracking', 'auth', 'websites'], () => {
      lastFetchMs = Date.now();
      void fetchLeads(true);
    });

    const handleVisibleRefresh = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastFetchMs >= 15_000) {
          lastFetchMs = now;
          void fetchLeads(true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibleRefresh);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibleRefresh);
      abortControllerRef.current?.abort();
    };
  }, [urlFiltersHydrated, fetchLeads]);

  const openLeadDetail = useCallback(
    (leadId: number, tab: 'info' | 'pipeline' | 'attachments' | 'activity' = 'info') => {
      if (typeof document !== 'undefined') {
        const scroller = document.getElementById('main-workspace-content');
        if (scroller) savedScrollTopRef.current = scroller.scrollTop;
      }
      setSelectedLeadId(leadId);
      setLeadDetailTab(tab);
    },
    [],
  );

  const closeLeadDetail = useCallback(() => {
    isDetailDirtyRef.current = false;
    populatedLeadIdRef.current = null;
    setSelectedLeadId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (
        url.searchParams.has('leadId') ||
        url.searchParams.has('highlight') ||
        url.searchParams.has('highlightLeadId')
      ) {
        url.searchParams.delete('leadId');
        url.searchParams.delete('highlight');
        url.searchParams.delete('highlightLeadId');
        window.history.replaceState({}, '', url.toString());
      }
      requestAnimationFrame(() => {
        const scroller = document.getElementById('main-workspace-content');
        if (scroller) scroller.scrollTop = savedScrollTopRef.current;
      });
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('create') === '1' && user && hasBaPermission(user.roleCode, 'LEAD_CREATE')) {
      setShowCreateModal(true);
      params.delete('create');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [user]);

  useEffect(() => {
    if (typeof window === 'undefined' || leads.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const highlightRaw =
      params.get('leadId') || params.get('highlightLeadId') || params.get('highlight');
    const highlightId = Number(highlightRaw);
    if (Number.isInteger(highlightId) && highlightId > 0) {
      const deepKey = `id:${highlightId}`;
      if (consumedDeepLinkRef.current === deepKey) return;
      const target = leads.find((l) => l.id === highlightId);
      if (target && selectedLeadId === null) {
        consumedDeepLinkRef.current = deepKey;
        openLeadDetail(target.id, 'info');
        return;
      }
    }
    const q = params.get('search');
    if (q && q.trim()) {
      const deepKey = `search:${q.trim().toLowerCase()}`;
      if (consumedDeepLinkRef.current === deepKey) return;
      const matched = leads.find(
        (l) => l.leadCode.toLowerCase() === q.trim().toLowerCase(),
      );
      if (matched && selectedLeadId === null) {
        consumedDeepLinkRef.current = deepKey;
        openLeadDetail(matched.id, 'info');
      }
    }
  }, [leads, selectedLeadId, openLeadDetail]);

  const {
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
  } = useLeadsDerivedAnalytics({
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
  });

  const handleResetAllFilters = useCallback(() => {
    setStatusFilter('all');
    setSourceWebsiteFilter('all');
    setDateRangePreset('ALL');
    setCustomStartDate('');
    setCustomEndDate('');
    setSpecialAlertFilter('none');
    setReminderFilter('none');
    setMissingProductOnly(false);
    setOverdueOnly(false);
    setUnreceivedOnly(false);
    setValidOnly(false);
    setIncludeSpam(true);
    setSalesIdFilter('all');
    setProductIdFilter('all');
    setB2bHorizonFilter('all');
    setSearchQuery('');
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tt-global-search', { detail: '' }));
    }
  }, []);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) || null,
    [leads, selectedLeadId],
  );

  const canEditLead = useCallback(
    (lead: LeadItemDto | null): boolean => {
      if (!lead || !user || lead.isAnonymized) return false;
      if (!hasBaPermission(user.roleCode, 'LEAD_UPDATE_PIPELINE')) return false;
      if (hasBaPermission(user.roleCode, 'LEAD_VIEW_ALL')) return true;
      return lead.assignedSalesId === user.id || lead.createdByName === user.fullName;
    },
    [user],
  );

  const canEditSelectedLead = useMemo(
    () => canEditLead(selectedLead),
    [canEditLead, selectedLead],
  );

  useEffect(() => {
    if (!selectedLead) {
      populatedLeadIdRef.current = null;
      isDetailDirtyRef.current = false;
      return;
    }
    // Protect unsaved inline form edits/notes from background refresh clobber
    if (populatedLeadIdRef.current === selectedLead.id && isDetailDirtyRef.current) {
      return;
    }
    populatedLeadIdRef.current = selectedLead.id;
    isDetailDirtyRef.current = false;

    setTargetStatus(selectedLead.pipelineStatus);
      setStatusReason(selectedLead.lostReason || '');
      setStatusNote('');
      setMarkQuoteResponded(Boolean(selectedLead.quoteRespondedAt));
      setBypassPriceCheckConfirmed(false);

      // Populate Direct Inline Edit form
      setEditPhone(selectedLead.phone || '');
      setEditContactName(selectedLead.contactName || '');
      setEditCompanyName(selectedLead.companyName || '');
      setEditProjectName(selectedLead.projectName || '');
      setEditEmail(selectedLead.email || '');
      setEditSelfSource(selectedLead.selfReportedSource || '');
      const splitDist = splitLeadDistrictField(selectedLead.hcmDistrict);
      setEditDistrict(splitDist.district);
      setEditWard(splitDist.ward);
      setEditProvince(
        selectedLead.province ||
          (selectedLead.areaType === 'hcm' ? 'TP. Hồ Chí Minh' : ''),
      );
      setEditAddress(selectedLead.installationAddress || '');
      setEditProductIds(selectedLead.products.map((p) => p.id));
      setEditTickReassign(false);
      setEditTickSuspect(Boolean(selectedLead.isPriceCheckSuspect));

      const rawCustomNote = selectedLead.customProductNote || '';
      const existingScheduledDate = extractScheduledFollowUpDate(rawCustomNote);
      setEditFollowUpDate(existingScheduledDate);
      const extractedCustomItems = Array.from(
        rawCustomNote.matchAll(/\[Dịch vụ khác:\s*([^\]]+)\]/g),
      ).map((m) => m[1].trim());
      setEditCustomServiceItems(extractedCustomItems);
      setEditCustomServiceDraft('');

      let cleanCustomNote = rawCustomNote
        .replace(/\[HẸN LIÊN HỆ:\s*[^\]]+\]/g, '')
        .replace(/\[Dịch vụ khác:\s*[^\]]+\]\s*·?\s*/g, '')
        .trim();
      for (const opt of B2B_HORIZON_OPTIONS) {
        cleanCustomNote = cleanCustomNote.replace(opt.tag, '').trim();
        for (const legacyTag of opt.legacyTags) {
          cleanCustomNote = cleanCustomNote.replace(legacyTag, '').trim();
        }
      }
      setEditCustomProductNote(cleanCustomNote);
      const detectedHorizon = getB2bFollowUpHorizon(selectedLead);
      setEditB2bHorizon(detectedHorizon.key);
      setEditUpdateNote('');
  }, [selectedLead]);

  const canSeePrivateQuote = useMemo(() => {
    if (!user) return false;
    return ['BOD', 'ADMIN', 'SALES_LEAD', 'SALES'].includes(user.roleCode);
  }, [user]);

  const canCreate = user ? hasBaPermission(user.roleCode, 'LEAD_CREATE') : false;
  const canUpdatePipeline = user ? hasBaPermission(user.roleCode, 'LEAD_UPDATE_PIPELINE') : false;
  const canReassign = user ? hasBaPermission(user.roleCode, 'LEAD_REASSIGN') : false;
  const canUploadAttachment = user ? hasBaPermission(user.roleCode, 'ATTACHMENT_UPLOAD_VIEW') : false;

  const groupedProducts = useMemo(() => {
    return {
      led: products.filter((p) => p.category === 'MAN_HINH_LED'),
      board: products.filter((p) => p.category === 'BANG_DIEN_TU'),
      other: products.filter((p) => p.category === 'KHAC'),
    };
  }, [products]);

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/v1/leads', {
        method: 'POST',
        csrfToken: user.csrfToken,
        body: {
          contactChannel: createChannel,
          phone: createPhone,
          contactName: createContactName || null,
          companyName: createCompanyName || null,
          projectName: createProjectName || null,
          email: createEmail || null,
          selfReportedSource: createSelfSource || null,
          areaType: inferAreaTypeFromProvince(createProvince),
          hcmDistrict: createDistrict || null,
          province: createProvince || null,
          installationAddress: createAddress || null,
          productIds: createProductIds,
          customProductNote: createCustomProductNote || null,
          initialNote: createInitialNote || null,
          reassignToSalesId:
            tickReassignOnCreate && createReassignSalesId ? Number(createReassignSalesId) : null,
          reassignReason: tickReassignOnCreate ? createReassignReason : null,
        },
      });
      setShowCreateModal(false);
      setCreatePhone('');
      setCreateContactName('');
      setCreateCompanyName('');
      setCreateProjectName('');
      setCreateEmail('');
      setCreateAddress('');
      setCreateInitialNote('');
      setFeedbackMsg('Đã tiếp nhận hồ sơ Lead mới và kiểm tra trùng lặp / dò giá thành công.');
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo Lead mới.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReceive = async (lead: LeadItemDto) => {
    if (!user) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${lead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'confirm_receive',
          expectedVersion: lead.version,
        },
      });
      setFeedbackMsg(`Đã xác nhận tiếp nhận Lead ${lead.leadCode} (giữ trạng thái Vừa nhận thông tin theo UC01).`);
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi xác nhận tiếp nhận.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateLeadInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedLead || !canEditSelectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const horizonOpt = B2B_HORIZON_OPTIONS.find((o) => o.key === editB2bHorizon);
      const composedCustomNote = [
        horizonOpt ? horizonOpt.tag : '',
        ...editCustomServiceItems.map((i) => `[Dịch vụ khác: ${i}]`),
        editCustomProductNote.trim(),
      ]
        .filter(Boolean)
        .join(' · ')
        .trim();

      const suspectTag = editTickSuspect
        ? '[NGHI VẤN: Đánh dấu kiểm tra dò giá / trùng]'
        : '';

      await apiRequest(`/api/v1/leads/${selectedLead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'update_info',
          expectedVersion: selectedLead.version,
          phone: editPhone.trim(),
          contactName: editContactName.trim() || null,
          companyName: editCompanyName.trim() || null,
          projectName: editProjectName.trim() || null,
          email: editEmail.trim() || null,
          selfReportedSource: editSelfSource.trim() || null,
          areaType: inferAreaTypeFromProvince(editProvince),
          hcmDistrict: composeLeadDistrictField(editWard, editDistrict),
          province: editProvince.trim() || null,
          installationAddress: editAddress.trim() || null,
          productIds: editProductIds.length > 0 ? editProductIds : selectedLead.products.map((p) => p.id),
          customProductNote: composedCustomNote || null,
          note:
            [
              suspectTag,
              editUpdateNote.trim() ||
                (horizonOpt
                  ? `Cập nhật hồ sơ Lead · Tình trạng nhu cầu: ${horizonOpt.shortLabel}`
                  : 'Cập nhật thông tin hồ sơ Lead.'),
            ]
              .filter(Boolean)
              .join(' '),
        },
      });
      isDetailDirtyRef.current = false;
      setFeedbackMsg(
        `Đã lưu cập nhật trực tiếp thông tin hồ sơ ${selectedLead.leadCode} thành công.`,
      );
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi cập nhật thông tin Lead.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransitionPipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${selectedLead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'transition_pipeline',
          expectedVersion: selectedLead.version,
          toStatus: targetStatus,
          reason: statusReason || null,
          noteContent: statusNote || null,
          markQuoteResponded,
          bypassPriceCheckConfirmed,
        },
      });
      isDetailDirtyRef.current = false;
      setFeedbackMsg(`Đã cập nhật trạng thái Pipeline của ${selectedLead.leadCode} sang "${PIPELINE_STATUS_LABELS[targetStatus]}".`);
      // UC01 4.6f: Nếu lý do Thất bại là "Đối thủ khảo giá", hỏi NVKD có muốn đăng cảnh báo dò giá không (5.1)
      if (
        targetStatus === 'lost' &&
        statusReason.trim().toLowerCase().includes('đối thủ khảo giá')
      ) {
        setCompetitorPromptLead(selectedLead);
      }
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái Pipeline.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReassignSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedLead || !reassignTargetId) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${selectedLead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'reassign_sales',
          expectedVersion: selectedLead.version,
          toSalesId: Number(reassignTargetId),
          reasonCategory: reassignCategory,
          reasonDetail: reassignDetail || null,
        },
      });
      const targetSalesObj = salesOptions.find((s) => s.id === Number(reassignTargetId));
      const fullTransferReason = reassignDetail ? `${reassignCategory}: ${reassignDetail}` : reassignCategory;
      isDetailDirtyRef.current = false;
      setFeedbackMsg(`Đã chuyển giao Lead ${selectedLead.leadCode} cho ${targetSalesObj?.fullName || 'NVKD mới'} và gửi thông báo CRM.`);
      setLastTransferShare({
        leadId: selectedLead.id,
        leadCode: selectedLead.leadCode,
        targetSalesName: targetSalesObj?.fullName || `NVKD #${reassignTargetId}`,
        reason: fullTransferReason,
        label: selectedLead.projectName || selectedLead.companyName || selectedLead.leadCode,
        copied: false,
      });
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi chuyển giao Lead.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkSpam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/leads/${selectedLead.id}`, {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          action: 'mark_spam',
          expectedVersion: selectedLead.version,
          spamReason,
        },
      });
      setFeedbackMsg(`Đã đánh dấu Spam cho ${selectedLead.leadCode} (${spamReason}).`);
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi đánh dấu Spam.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePriceAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedLead) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append('leadId', String(selectedLead.id));
      formData.append('reasonEvidence', priceCheckReason);
      if (priceCheckFile) {
        formData.append('screenshot', priceCheckFile);
      }
      await apiRequest('/api/v1/leads/price-check-alerts', {
        method: 'POST',
        csrfToken: user.csrfToken,
        isFormData: true,
        body: formData,
      });
      setPriceCheckReason('');
      setPriceCheckFile(null);
      setCompetitorPromptLead(null);
      setFeedbackMsg(`Đã đăng cảnh báo nghi đối thủ dò giá cho ${selectedLead.leadCode} và thông báo tới Sales/Marketing/Ads.`);
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi đăng cảnh báo dò giá.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismissPriceAlertById = async (alertId: number, reason: string) => {
    if (!user || !reason.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/v1/leads/price-check-alerts', {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: { alertId, dismissReason: reason.trim() },
      });
      setFeedbackMsg('Đã gỡ cảnh báo dò giá và tự động bỏ cờ "Nghi dò giá" trên các Lead liên quan (UC01 5.3).');
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gỡ cảnh báo dò giá.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismissPriceAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !dismissingAlert || !dismissAlertReason.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/v1/leads/price-check-alerts', {
        method: 'PATCH',
        csrfToken: user.csrfToken,
        body: {
          alertId: dismissingAlert.id,
          dismissReason: dismissAlertReason.trim(),
        },
      });
      setFeedbackMsg(
        `Đã gỡ cảnh báo dò giá cho ${dismissingAlert.companyName || dismissingAlert.phone} và tự động bỏ cờ "Nghi dò giá" trên các Lead liên quan (UC01 5.3).`,
      );
      setDismissingAlert(null);
      setDismissAlertReason('');
      await fetchLeads();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gỡ cảnh báo dò giá.');
    } finally {
      setSubmitting(false);
    }
  };

  const {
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
  } = useLeadsSecondaryActions({
    user,
    selectedLead,
    leads,
    salesOptions,
    timeFilteredLeads,
    classifyReminderCategories,
    attachmentFiles,
    attachmentFile,
    attachmentType,
    attachmentCaption,
    setAttachmentFile,
    setAttachmentFiles,
    setAttachmentCaption,
    editAttachmentName,
    editAttachmentType,
    editAttachmentCaption,
    setEditingAttachmentId,
    setSubmitting,
    setErrorMsg,
    setFeedbackMsg,
    fetchLeads,
    setSalesOptions,
    myReceivingStatus,
    reassignSalesSearch,
    setNudgingLeadId,
    setBatchNudgeBusyKey,
    setBatchNudgeFeedback,
    setReminderAcknowledgedMap,
    setSelectedLeadId,
  });

  const handleCopyTransferZaloText = async () => {
    if (!lastTransferShare || typeof window === 'undefined') return;
    const directUrl = `${window.location.origin}/leads?leadId=${lastTransferShare.leadId}`;
    const text = `[Toàn Trung CRM] Mình vừa chuyển giao Lead ${lastTransferShare.leadCode} (${lastTransferShare.label}) cho ${lastTransferShare.targetSalesName} · Lý do: ${lastTransferShare.reason}. Bấm link để mở & xác nhận tiếp nhận ngay: ${directUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      setLastTransferShare((prev) => (prev ? { ...prev, copied: true } : null));
    } catch {
      setFeedbackMsg(`Tin nhắn gửi Zalo: ${text}`);
    }
  };

  return (
    <div className="space-y-3.5">
      <LeadTransferBanners
        pendingTransferredToMeLeads={pendingTransferredToMeLeads}
        pendingTransferredByMeLeads={pendingTransferredByMeLeads}
        lastTransferShare={lastTransferShare}
        submitting={submitting}
        formatWaitingDuration={formatWaitingDuration}
        onOpenLeadDetail={(id, tab) => openLeadDetail(id, tab)}
        onConfirmReceive={(lead) => void handleConfirmReceive(lead)}
        onSendReminderNudge={(lead, reason) => void handleSendReminderNudge(lead, reason)}
        onCopyTransferZaloText={() => void handleCopyTransferZaloText()}
        onDismissTransferShare={() => setLastTransferShare(null)}
      />

      <LeadSummaryAndRemindersBar
        user={user}
        canCreate={canCreate}
        isReceivingLeads={isReceivingLeads}
        onToggleReceivingStatus={handleToggleReceivingStatus}
        exportHref={exportHref}
        products={products}
        salesOptions={salesOptions}
        priceCheckAlerts={priceCheckAlerts}
        b2bSummaryCounts={b2bSummaryCounts}
        reminderStats={reminderStats}
        unreceivedCount={unreceivedCount}
        overdueCount={overdueCount}
        viewMode={viewMode}
        setViewMode={setViewMode}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        specialAlertFilter={specialAlertFilter}
        setSpecialAlertFilter={setSpecialAlertFilter}
        reminderFilter={reminderFilter}
        setReminderFilter={setReminderFilter}
        b2bHorizonFilter={b2bHorizonFilter}
        setB2bHorizonFilter={setB2bHorizonFilter}
        sourceWebsiteFilter={sourceWebsiteFilter}
        setSourceWebsiteFilter={setSourceWebsiteFilter}
        dateRangePreset={dateRangePreset as StandardDatePreset}
        setDateRangePreset={setDateRangePreset}
        customStartDate={customStartDate}
        setCustomStartDate={setCustomStartDate}
        customEndDate={customEndDate}
        setCustomEndDate={setCustomEndDate}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        missingProductOnly={missingProductOnly}
        setMissingProductOnly={setMissingProductOnly}
        salesIdFilter={salesIdFilter}
        setSalesIdFilter={setSalesIdFilter}
        productIdFilter={productIdFilter}
        setProductIdFilter={setProductIdFilter}
        overdueOnly={overdueOnly}
        setOverdueOnly={setOverdueOnly}
        unreceivedOnly={unreceivedOnly}
        setUnreceivedOnly={setUnreceivedOnly}
        validOnly={validOnly}
        setValidOnly={setValidOnly}
        setIncludeSpam={setIncludeSpam}
        setCurrentPage={setCurrentPage}
        hasAnyActiveFilter={hasAnyActiveFilter}
        onResetAllFilters={handleResetAllFilters}
        onOpenImportModal={() => {
          setImportPreviewRows([]);
          setImportFileName(null);
          setImportPastedText('');
          setShowImportModal(true);
        }}
        onOpenCreateModal={() => setShowCreateModal(true)}
        onOpenProductCatalogModal={() => setShowProductCatalogModal(true)}
        onOpenPriceAlertDirectory={() => setShowPriceAlertDirectory(true)}
      />

      {/* Role Anonymization Notice (Clean business wording) */}
      {leads.some((l) => l.isAnonymized) && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Chế độ bảo mật thông tin khách hàng:</strong> Tài khoản{' '}
            <strong>{user?.roleName}</strong> được phép theo dõi nguồn chiến dịch, dòng sản phẩm và tiến độ Pipeline, nhưng thông tin định danh khách hàng (SĐT, Email, Địa chỉ chi tiết, Tệp đính kèm) được ẩn theo quy định phân quyền.
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center justify-between"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 font-semibold"
          >
            Đóng
          </button>
        </div>
      )}

      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-emerald-700 font-semibold"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Main Content: Table View vs Kanban View */}
      {loading ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-3 animate-pulse">
          <div className="h-10 bg-slate-100 rounded-xl w-full" />
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="h-14 bg-slate-50 rounded-xl w-full border border-slate-100" />
          ))}
        </div>
      ) : (
        <LeadListAndKanbanView
          mode={viewMode === 'kanban' ? 'kanban' : 'table'}
          leads={leads}
          displayedLeads={displayedLeads}
          paginatedLeads={paginatedLeads}
          priceCheckAlerts={priceCheckAlerts}
          fraudByLeadId={fraudByLeadId}
          safePage={safePage}
          pageSize={pageSize}
          totalPages={totalPages}
          totalFilteredCount={totalFilteredCount}
          setPageSize={setPageSize}
          setCurrentPage={setCurrentPage}
          onOpenLeadDetail={(leadId) => openLeadDetail(leadId, 'info')}
          onSelectLeadDirect={(leadId) => {
            setSelectedLeadId(leadId);
            setLeadDetailTab('info');
          }}
          onOpenInvestigative={(lead) => setInvestigativeLead(lead)}
        />
      )}

      {/* Modal Tạo Lead Thủ Công */}
      {showCreateModal && (
        <ManualLeadModal
          open={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          products={products}
          salesOptions={salesOptions}
          currentUserId={user?.id}
          csrfToken={user?.csrfToken}
          existingLeads={leads}
          onOpenExistingLead={(leadId) => {
            setShowCreateModal(false);
            setSelectedLeadId(leadId);
            setLeadDetailTab('info');
          }}
          onCreatedSuccess={async (leadCode, assignedMsg, transferMeta) => {
            setFeedbackMsg(`Đã tạo thành công hồ sơ ${leadCode}. ${assignedMsg}`);
            if (transferMeta) {
              setLastTransferShare({ ...transferMeta, copied: false });
            }
            await fetchLeads();
          }}
        />
      )}

      {/* Modal Tạo Lead Tự Động Từ Gmail */}
      {showGmailSyncModal && (
        <GmailSyncModal
          open={showGmailSyncModal}
          onClose={() => setShowGmailSyncModal(false)}
          csrfToken={user?.csrfToken}
          onSynced={() => {
            void fetchLeads();
          }}
        />
      )}

      {/* Modal Quản lý Danh mục Sản phẩm & Nhóm SP (Admin) */}
      {showProductCatalogModal && (
        <ProductCatalogModal
          open={showProductCatalogModal}
          onClose={() => setShowProductCatalogModal(false)}
          csrfToken={user?.csrfToken}
          onCatalogUpdated={() => fetchLeads(true)}
        />
      )}

      {showImportModal && (
        <LeadExcelImportModal
          open={showImportModal}
          onClose={() => setShowImportModal(false)}
          user={user}
          leads={leads}
          onImported={async (msg) => {
            setFeedbackMsg(msg);
            await fetchLeads();
          }}
          onOpenLeadDetail={(leadId) => {
            setSelectedLeadId(leadId);
            setLeadDetailTab('info');
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}

      {/* Modal / Dialog Chi tiết Lead & Chỉnh sửa Trực tiếp theo Phân quyền */}
      {selectedLead && (
        <LeadDetailModal
          user={user}
          selectedLead={selectedLead}
          leads={leads}
          priceCheckAlerts={priceCheckAlerts}
          fraudByLeadId={fraudByLeadId}
          leadDetailTab={leadDetailTab}
          setLeadDetailTab={setLeadDetailTab}
          canEditSelectedLead={canEditSelectedLead}
          canReassign={canReassign}
          canUploadAttachment={canUploadAttachment}
          submitting={submitting}
          errorMsg={errorMsg}
          setErrorMsg={setErrorMsg}
          feedbackMsg={feedbackMsg}
          setFeedbackMsg={setFeedbackMsg}
          isDetailDirtyRef={isDetailDirtyRef}
          onConfirmReceive={handleConfirmReceive}
          onClose={closeLeadDetail}
          infoTabProps={{
            products,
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
            onUpdateLeadInfo: handleUpdateLeadInfo,
            onOpenProductCatalogModal: () => setShowProductCatalogModal(true),
            onCloseModal: () => setSelectedLeadId(null),
            onSelectLead: (leadId) => {
              setSelectedLeadId(leadId);
              setLeadDetailTab('info');
            },
            onFeedback: (msg) => setFeedbackMsg(msg),
          }}
          pipelineTabProps={{
            targetStatus,
            setTargetStatus,
            statusReason,
            setStatusReason,
            statusNote,
            setStatusNote,
            markQuoteResponded,
            setMarkQuoteResponded,
            bypassPriceCheckConfirmed,
            setBypassPriceCheckConfirmed,
            priceCheckReason,
            setPriceCheckReason,
            spamReason,
            setSpamReason,
            reassignCategory,
            setReassignCategory,
            reassignTargetId,
            setReassignTargetId,
            reassignDetail,
            setReassignDetail,
            filteredSalesForReassign,
            onTransitionPipeline: handleTransitionPipeline,
            onCreatePriceAlert: handleCreatePriceAlert,
            onMarkSpam: handleMarkSpam,
            onReviewSpam: handleReviewSpam,
            onReassignSales: handleReassignSales,
          }}
          attachmentsTabProps={{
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
            onUploadAttachment: handleUploadAttachment,
            onSaveEditAttachment: handleSaveEditAttachment,
            onDeleteAttachment: handleDeleteAttachment,
          }}
        />
      )}

      {(investigativeLead || competitorPromptLead || showPriceAlertDirectory) && (
        <LeadRiskAndFraudModals
          user={user}
          leads={leads}
          priceCheckAlerts={priceCheckAlerts}
          fraudByLeadId={fraudByLeadId}
          investigativeLead={investigativeLead}
          onCloseInvestigative={() => setInvestigativeLead(null)}
          canEditInvestigativeLead={investigativeLead ? canEditLead(investigativeLead) : false}
          onOpenLeadDetail={(leadId) => {
            setSelectedLeadId(leadId);
            setLeadDetailTab('info');
          }}
          competitorPromptLead={competitorPromptLead}
          onCloseCompetitorPrompt={() => setCompetitorPromptLead(null)}
          priceCheckReason={priceCheckReason}
          onChangePriceCheckReason={setPriceCheckReason}
          onChangePriceCheckFile={setPriceCheckFile}
          onSubmitPriceAlert={handleCreatePriceAlert}
          showPriceAlertDirectory={showPriceAlertDirectory}
          onClosePriceAlertDirectory={() => setShowPriceAlertDirectory(false)}
          onDismissPriceAlertSubmit={handleDismissPriceAlertById}
          submitting={submitting}
          setSubmitting={setSubmitting}
          onRefreshLeads={fetchLeads}
          onFeedback={(msg) => setFeedbackMsg(msg)}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}
    </div>
  );
}



