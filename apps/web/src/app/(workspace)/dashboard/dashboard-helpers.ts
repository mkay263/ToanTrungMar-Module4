import type { DashboardDatePreset } from '@toantrung/contracts';

export interface PersonalHandoverItem {
  leadId: number;
  leadCode: string;
  version: number;
  customerLabel: string;
  projectName: string | null;
  phone: string;
  pipelineStatus: string;
  fromSalesName: string | null;
  toSalesName: string | null;
  transferReason: string | null;
  transferredAt: string;
  waitingMinutes: number;
  slaLevel: 'normal' | 'warning' | 'overdue';
  nudgedRecently: boolean;
}

export interface PersonalPriorityLead {
  leadId: number;
  leadCode: string;
  customerLabel: string;
  projectName: string | null;
  scheduledDate: string | null;
  waitingDays: number;
  pipelineStatus: string;
}

export interface PersonalDesignItem {
  id: number;
  projectName: string;
  designStatus: string;
  requestType: string;
  leadCode: string | null;
  updatedAt: string;
}

export interface RecentTeamActivity {
  id: number;
  leadId: number;
  leadCode: string;
  customerLabel: string;
  actionType: string;
  actorName: string;
  summary: string;
  createdAt: string;
}

export interface PersonalDashboardPayload {
  generatedAt: string;
  vnDateToday: string;
  roleCode: string;
  isAnonymized: boolean;
  canManageLeads: boolean;
  canViewAllLeads: boolean;
  incomingHandovers: PersonalHandoverItem[];
  outgoingHandovers: PersonalHandoverItem[];
  overdueTeamHandovers: PersonalHandoverItem[];
  todayCallbacks: PersonalPriorityLead[];
  overdueQuotes7d: PersonalPriorityLead[];
  overdueQuotesTotal: number;
  myDesignItems: PersonalDesignItem[];
  designCompletedRecentCount: number;
  designPendingCount: number;
  todayStats: {
    newLeadsToday: number;
    pendingIncomingCount: number;
    pendingOutgoingCount: number;
    overdueQuotesCount: number;
    designPendingCount: number;
  };
  recentActivities: RecentTeamActivity[];
}


export const DONUT_COLORS = ['#1E3A8A', '#0EA5E9', '#10B981', '#F59E0B', '#8B5CF6', '#94A3B8'];

export function buildDashboardApiPath(scope: {
  preset: string;
  from: string;
  to: string;
}): string {
  const qs = new URLSearchParams({
    websiteId: 'all',
    preset: scope.preset || '7D',
    compact: '1',
  });
  if (scope.preset === 'CUSTOM' && scope.from && scope.to) {
    qs.set('from', scope.from);
    qs.set('to', scope.to);
  }
  return `/api/v1/reports?${qs.toString()}`;
}

export function getSlaAccentBar(level: 'normal' | 'warning' | 'overdue') {
  if (level === 'overdue') return 'bg-rose-500';
  if (level === 'warning') return 'bg-amber-500';
  return 'bg-blue-500';
}

export function getSlaTextTone(level: 'normal' | 'warning' | 'overdue') {
  if (level === 'overdue') return 'text-rose-700 bg-rose-50';
  if (level === 'warning') return 'text-amber-800 bg-amber-50';
  return 'text-[#1E3A8A] bg-blue-50/80';
}

export function getActivityDotColor(actionType: string) {
  if (actionType === 'status_change' || actionType === 'confirm_receive') return 'bg-emerald-500';
  if (actionType === 'reassign_sales') return 'bg-blue-500';
  if (actionType === 'quote_version') return 'bg-amber-500';
  if (actionType === 'design_completed') return 'bg-violet-500';
  return 'bg-slate-400';
}

export function mapToDashboardPreset(nextPreset: string): DashboardDatePreset {
  if (
    nextPreset === 'TODAY' ||
    nextPreset === 'YESTERDAY' ||
    nextPreset === '7D' ||
    nextPreset === '30D' ||
    nextPreset === 'CUSTOM'
  ) {
    return nextPreset;
  }
  return 'CUSTOM';
}

