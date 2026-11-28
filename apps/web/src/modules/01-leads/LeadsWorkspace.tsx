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
  Calculator,
  Clock,
  Columns2,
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
const LeadSavedSmartViewsBar = dynamic(
  () => import('./LeadSavedSmartViewsBar'),
  { ssr: false },
);
const LedTechnicalSpecSheetModal = dynamic(
  () => import('./LedTechnicalSpecSheetModal'),
  { ssr: false },
);
const LeadSplitTriageView = dynamic(
  () => import('./LeadSplitTriageView'),
  { ssr: false },
);
import { LeadSummaryAndRemindersBar } from './LeadSummaryAndRemindersBar';
import { LeadListAndKanbanView } from './LeadListAndKanbanView';
import { LeadBulkActionBar } from './LeadBulkActionBar';
import { LeadDetailModal } from './LeadDetailModal';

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
  const [showLedSpecModal, setShowLedSpecModal] = useState(false);
  const [ledSpecTargetLead, setLedSpecTargetLead] = useState<LeadItemDto | null>(null);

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
    onQuickActionLedSpec: () => {
      setLedSpecTargetLead(null);
      setShowLedSpecModal(true);
    },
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
  const [bulkSelectedLeadIds, setBulkSelectedLeadIds] = useState<number[]>([]);
  const canBulkReassign = Boolean(user && hasBaPermission(user.roleCode, 'LEAD_REASSIGN'));
  const canBulkUpdatePipeline = Boolean(
    user && hasBaPermission(user.roleCode, 'LEAD_UPDATE_PIPELINE'),
  );
  const canUseBulkSelection = canBulkReassign || canBulkUpdatePipeline;

  useEffect(() => {
    setBulkSelectedLeadIds([]);
  }, [currentPage, statusFilter, sourceWebsiteFilter, viewMode, specialAlertFilter, reminderFilter]);

  const handleToggleBulkLead = useCallback((leadId: number) => {
    setBulkSelectedLeadIds((prev) =>
      prev.includes(leadId) ? prev.filter((id) => id !== leadId) : [...prev, leadId],
    );
  }, []);

  const handleToggleBulkSelectAllVisible = useCallback((visibleIds: number[]) => {
    setBulkSelectedLeadIds((prev) => {
      const prevSet = new Set(prev);
      const allSelected = visibleIds.length > 0 && visibleIds.every((id) => prevSet.has(id));
      if (allSelected) {
        return prev.filter((id) => !visibleIds.includes(id));
      }
      const merged = new Set(prev);
      for (const id of visibleIds) merged.add(id);
      return Array.from(merged);
    });
  }, []);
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
      {(pendingTransferredToMeLeads.length > 0 || pendingTransferredByMeLeads.length > 0) && (
        <div
          role="region"
          aria-label="Theo dõi chuyển giao Lead 2 chiều"
          className={`grid grid-cols-1 ${
            pendingTransferredToMeLeads.length > 0 && pendingTransferredByMeLeads.length > 0
              ? 'xl:grid-cols-2'
              : ''
          } gap-3`}
        >
          {pendingTransferredToMeLeads.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/85 px-4 py-3 shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                  <Bell className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Chờ bạn tiếp nhận ({pendingTransferredToMeLeads.length} Lead):
                  </span>
                </div>
                <span className="text-[11px] text-amber-800 font-medium">
                  Bấm xác nhận để bắt đầu chăm sóc
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                {pendingTransferredToMeLeads.slice(0, 3).map((tLead) => {
                  const transferAct = (tLead.activities || []).find(
                    (a) => a.actionType === 'reassign_sales' || a.actionType === 'auto_reassign',
                  );
                  const waitMins = Math.max(
                    0,
                    Math.floor(
                      (Date.now() -
                        new Date(transferAct?.createdAt || tLead.createdAt || tLead.contactedAt).getTime()) /
                        60_000,
                    ),
                  );
                  const slaBadge =
                    waitMins >= 240
                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                      : waitMins >= 120
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-blue-50 text-[#1E3A8A] border-blue-200';
                  return (
                    <div
                      key={tLead.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span
                          className="font-mono font-extrabold text-[#1E3A8A]"
                          title={tLead.leadCode}
                        >
                          {formatCompactLeadCode(tLead.leadCode)}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">
                          {tLead.projectName || tLead.companyName || tLead.phone}
                        </span>
                        <span className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold ${slaBadge}`}>
                          {formatWaitingDuration(waitMins)}
                        </span>
                        {transferAct && (
                          <span className="ml-2 text-slate-600">
                            (Từ <strong>{transferAct.actorName}</strong>
                            {transferAct.reason ? ` · ${transferAct.reason}` : ''})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openLeadDetail(tLead.id, 'info')}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold"
                        >
                          Mở hồ sơ
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleConfirmReceive(tLead)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Xác nhận nhận</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {pendingTransferredByMeLeads.length > 0 && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F275C]">
                  <ArrowRightLeft className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>
                    Bạn đã chuyển — Đang chờ nhận ({pendingTransferredByMeLeads.length} Lead):
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">Theo dõi 2 chiều</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {pendingTransferredByMeLeads.slice(0, 3).map((oLead) => {
                  const transferAct = (oLead.activities || []).find(
                    (a) => a.actionType === 'reassign_sales',
                  );
                  const waitMins = Math.max(
                    0,
                    Math.floor(
                      (Date.now() -
                        new Date(transferAct?.createdAt || oLead.createdAt || oLead.contactedAt).getTime()) /
                        60_000,
                    ),
                  );
                  const slaBadge =
                    waitMins >= 240
                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                      : waitMins >= 120
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-slate-100 text-slate-700 border-slate-200';
                  return (
                    <div
                      key={oLead.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/80 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span
                          className="font-mono font-bold text-[#1E3A8A]"
                          title={oLead.leadCode}
                        >
                          {formatCompactLeadCode(oLead.leadCode)}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">
                          {oLead.companyName || oLead.contactName || oLead.phone}
                        </span>
                        <span className="ml-2 text-slate-600">
                          → Chờ <strong>{oLead.assignedSalesName || 'NVKD'}</strong>
                        </span>
                        <span className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold ${slaBadge}`}>
                          {formatWaitingDuration(waitMins)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openLeadDetail(oLead.id, 'info')}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold"
                        >
                          Mở
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            void handleSendReminderNudge(
                              oLead,
                              'Nhắc tiếp nhận Lead chuyển giao',
                            )
                          }
                          className="px-2.5 py-1 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#1E3A8A] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          <span>Nhắc nhẹ</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {lastTransferShare && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-emerald-950 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              Đã chuyển giao <strong>{lastTransferShare.leadCode}</strong> cho{' '}
              <strong>{lastTransferShare.targetSalesName}</strong> (đã gửi thông báo trên CRM).
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyTransferZaloText()}
              className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 transition ${
                lastTransferShare.copied
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#1E3A8A] hover:bg-[#1553A2] text-white'
              }`}
            >
              <span>
                {lastTransferShare.copied
                  ? '✓ Đã copy! Dán gửi Zalo/Chat ngay'
                  : '📋 Copy tin nhắn & link gửi Zalo'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLastTransferShare(null)}
              className="p-1 text-emerald-700 hover:text-emerald-950 font-bold"
              title="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <LeadSummaryAndRemindersBar
        user={user}
        canCreate={canCreate}
        isReceivingLeads={isReceivingLeads}
        onToggleReceivingStatus={handleToggleReceivingStatus}
        exportHref={exportHref}
        selectedLead={selectedLead ?? null}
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
        onOpenLedSpec={(targetLead) => {
          setLedSpecTargetLead(targetLead);
          setShowLedSpecModal(true);
        }}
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

      <LeadSavedSmartViewsBar
        user={user}
        currentFilters={{
          statusFilter,
          sourceWebsiteFilter,
          overdueOnly,
          unreceivedOnly,
          specialAlertFilter,
        }}
        onApplyView={(f) => {
          setStatusFilter(f.statusFilter || 'all');
          setSourceWebsiteFilter(f.sourceWebsiteFilter || 'all');
          setOverdueOnly(Boolean(f.overdueOnly));
          setUnreceivedOnly(Boolean(f.unreceivedOnly));
          setSpecialAlertFilter((f.specialAlertFilter as typeof specialAlertFilter) || 'none');
          setReminderFilter('none');
          setCurrentPage(1);
        }}
      />

      {/* Main Content: Table View vs Split-View vs Kanban View */}
      {!loading && viewMode === 'table' && canUseBulkSelection && bulkSelectedLeadIds.length > 0 && (
        <LeadBulkActionBar
          selectedIds={bulkSelectedLeadIds}
          canReassign={canBulkReassign}
          canUpdatePipeline={canBulkUpdatePipeline}
          salesOptions={salesOptions}
          csrfToken={user?.csrfToken}
          onClearSelection={() => setBulkSelectedLeadIds([])}
          onCompleted={async (_result, summaryMessage) => {
            setBulkSelectedLeadIds([]);
            setErrorMsg(null);
            setFeedbackMsg(summaryMessage);
            await fetchLeads();
          }}
          onError={(msg) => setErrorMsg(msg)}
        />
      )}
      {loading ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-3 animate-pulse">
          <div className="h-10 bg-slate-100 rounded-xl w-full" />
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="h-14 bg-slate-50 rounded-xl w-full border border-slate-100" />
          ))}
        </div>
      ) : viewMode === 'split' ? (
        <LeadSplitTriageView
          leads={displayedLeads}
          allScopedLeads={leads}
          user={user}
          canEditLead={canEditLead}
          onOpenFullModal={(leadId) => {
            setSelectedLeadId(leadId);
            setLeadDetailTab('info');
          }}
          onOpenLedSpec={(targetLead) => {
            setLedSpecTargetLead(targetLead);
            setShowLedSpecModal(true);
          }}
          onRefreshLeads={fetchLeads}
          onFeedback={(msg) => setFeedbackMsg(msg)}
          onError={(msg) => setErrorMsg(msg)}
        />
      ) : (
        <LeadListAndKanbanView
          mode={viewMode === 'table' ? 'table' : 'kanban'}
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
          selectionEnabled={viewMode === 'table' && canUseBulkSelection}
          selectedLeadIds={bulkSelectedLeadIds}
          onToggleLeadSelect={handleToggleBulkLead}
          onToggleSelectAllVisible={handleToggleBulkSelectAllVisible}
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

      {showLedSpecModal && (
        <LedTechnicalSpecSheetModal
          open={showLedSpecModal}
          onClose={() => setShowLedSpecModal(false)}
          user={user}
          lead={ledSpecTargetLead || selectedLead || null}
          onSavedToLead={(msg) => {
            setFeedbackMsg(msg);
            void fetchLeads();
          }}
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

