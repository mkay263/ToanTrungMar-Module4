export type MainBusinessTab = 'traffic' | 'ads';
export type TrafficTableSubTab = 'channels' | 'landing_pages' | 'actions';
export type TrackingSectionId =
  | 'overview'
  | 'landing_pages'
  | 'channels'
  | 'actions'
  | 'devices_geo'
  | 'ads_campaigns'
  | 'ads_daily'
  | 'ads_landing_pages'
  | 'ads_search_terms'
  | 'ads_breakdowns';

export const VALID_TRACKING_SECTIONS: ReadonlySet<string> = new Set([
  'overview',
  'landing_pages',
  'channels',
  'actions',
  'devices_geo',
  'ads_campaigns',
  'ads_daily',
  'ads_landing_pages',
  'ads_search_terms',
  'ads_breakdowns',
]);

export const SECTION_META: Record<TrackingSectionId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Lưu lượng truy cập (GA4)',
    subtitle: 'Người dùng mới, phiên truy cập và kênh thu hút',
  },
  landing_pages: {
    title: 'Trang đích',
    subtitle: 'Lưu lượng khách mới theo từng nhóm trang',
  },
  channels: {
    title: 'Hiệu suất kênh',
    subtitle: 'Kênh tiếp thị, nguồn truy cập và Lead đối soát',
  },
  actions: {
    title: 'Sự kiện & Realtime 30 phút',
    subtitle: 'Hoạt động trong 30 phút qua và lượt tương tác trong kỳ',
  },
  devices_geo: {
    title: 'Thiết bị & Khu vực',
    subtitle: 'Phân bổ theo thiết bị và tỉnh thành truy cập',
  },
  ads_campaigns: {
    title: 'Chiến dịch Google Ads',
    subtitle: 'Hiệu suất chiến dịch, link đích và chi phí trên mỗi Lead',
  },
  ads_daily: {
    title: 'Chi phí theo ngày',
    subtitle: 'Theo dõi chi phí, CTR, CPC theo từng ngày',
  },
  ads_landing_pages: {
    title: 'Trang đích quảng cáo',
    subtitle: 'Hiệu suất từng URL đích từ Google Ads',
  },
  ads_search_terms: {
    title: 'Cụm từ tìm kiếm',
    subtitle: 'Truy vấn thực tế khách tìm trước khi nhấp quảng cáo',
  },
  ads_breakdowns: {
    title: 'Nhóm QC & Từ khóa',
    subtitle: 'Nhóm quảng cáo, từ khóa, thiết bị và khung giờ',
  },
};

export const SELECTED_EVENTS_STORAGE_KEY = 'tt_m02_selected_events_v1';
export const DEFAULT_TRACKED_EVENTS = [
  'GA4_Form',
  'GA4_Phone_713',
  'GA4_Zalo_713',
  'GA4_Zalo_800',
  'click',
  'form_submit',
  'generate_lead',
];

export function buildM02ApiPath(
  scope: { websiteId: string; preset: string; from: string; to: string },
  page: number,
  adsPage: number,
  adsScope: 'all' | 'website',
  compare: boolean,
): string {
  const qs = new URLSearchParams({
    view: 'spec',
    websiteId: scope.websiteId || 'all',
    preset: scope.preset || '7D',
    page: String(page),
    pageSize: '60',
    adsPage: String(adsPage),
    adsPageSize: '100',
    adsScope,
  });
  if (compare) qs.set('compare', '1');
  if (scope.preset === 'CUSTOM' && scope.from && scope.to) {
    qs.set('from', scope.from);
    qs.set('to', scope.to);
  }
  return `/api/v1/tracking?${qs.toString()}`;
}

