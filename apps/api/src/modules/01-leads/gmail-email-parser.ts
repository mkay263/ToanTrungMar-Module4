import { normalizeVietnamPhone } from '@toantrung/contracts';

export interface GmailMimePart {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailMimePart[];
  headers?: Array<{ name?: string; value?: string }>;
}

export function parseEmailAddressHeader(fromHeader: string): {
  contactName: string | null;
  email: string | null;
  companyHint: string | null;
} {
  const raw = (fromHeader || '').trim();
  if (!raw) return { contactName: null, email: null, companyHint: null };

  const angleMatch = raw.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+)>$/);
  let contactName: string | null = null;
  let email: string | null = null;

  if (angleMatch) {
    const rawName = angleMatch[1].trim().replace(/^["']+|["']+$/g, '');
    contactName = rawName || null;
    email = angleMatch[2].trim().toLowerCase();
  } else {
    const emailOnly = raw.match(/([^\s<>,"']+@[^\s<>,"']+)/);
    if (emailOnly) {
      email = emailOnly[1].trim().toLowerCase();
    }
  }

  let companyHint: string | null = null;
  if (email) {
    const domain = email.split('@')[1] || '';
    if (domain && !FREE_EMAIL_DOMAINS.has(domain)) {
      const label = domain.split('.')[0] || '';
      if (label.length >= 2) {
        companyHint = label.charAt(0).toUpperCase() + label.slice(1);
      }
    }
  }

  return { contactName, email, companyHint };
}

/**
 * Tìm số điện thoại Việt Nam hợp lệ đầu tiên trong tiêu đề hoặc nội dung email.
 */
export function extractVietnamPhoneFromText(text: string): {
  normalizedPhone: string | null;
  isUnstandardized: boolean;
} {
  if (!text) return { normalizedPhone: null, isUnstandardized: true };
  const candidates = text.match(/(?:\+?84|0)(?:[\s.\-]*\d){8,10}/g) || [];
  for (const raw of candidates) {
    const { normalizedPhone, isUnstandardized } = normalizeVietnamPhone(raw);
    if (!isUnstandardized && /^0[35789]\d{8}$/.test(normalizedPhone)) {
      return { normalizedPhone, isUnstandardized: false };
    }
  }
  for (const raw of candidates) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 12) {
      const { normalizedPhone, isUnstandardized } = normalizeVietnamPhone(raw);
      return { normalizedPhone, isUnstandardized };
    }
  }
  return { normalizedPhone: null, isUnstandardized: true };
}

function decodeBase64Url(data: string): string {
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(normalized, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface GmailMimePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMimePart[];
}

export function decodeGmailBody(payload?: GmailMimePart | null): string {
  if (!payload) return '';
  let plainText = '';
  let htmlText = '';

  const walk = (part: GmailMimePart) => {
    const mime = (part.mimeType || '').toLowerCase();
    if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data);
      if (mime === 'text/plain' && !plainText) {
        plainText = decoded;
      } else if (mime === 'text/html' && !htmlText) {
        htmlText = stripHtmlTags(decoded);
      } else if (!mime.startsWith('multipart/') && !plainText && !htmlText) {
        plainText = decoded;
      }
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  };

  walk(payload);
  return (plainText || htmlText).replace(/\r\n/g, '\n').trim();
}

export function parseStructuredFormEmailBody(
  subject: string,
  bodyText: string,
  fromHeader = '',
): ParsedStructuredFormEmail {
  return parseStructuredFormEmailBodyCore(subject, bodyText, fromHeader, {
    normalizeVietnamPhone,
    findProvinceEntry,
    inferAreaTypeFromProvince,
  });
}

const PROMO_OR_SYSTEM_SUBJECT_PATTERNS = [
  'khuyến mãi',
  'khuyen mai',
  'giảm giá',
  'giam gia',
  'ưu đãi',
  'uu dai',
  'voucher',
  'newsletter',
  'bản tin',
  'ban tin',
  'unsubscribe',
  'hủy đăng ký',
  'huy dang ky',
  'mã otp',
  'ma otp',
  'verification code',
  'xác nhận tài khoản',
  'xac nhan tai khoan',
  'hóa đơn điện tử',
  'hoa don dien tu',
  'thông báo tuyển dụng',
  'ứng tuyển',
  'ung tuyen',
  'delivery status notification',
];

export function stripSignatureAndPromoFooter(bodyText: string): string {
  if (!bodyText) return '';
  const lines = bodyText.replace(/\r\n/g, '\n').split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      /^--\s*$/.test(trimmed) ||
      /^_{3,}$/.test(trimmed) ||
      /^-{4,}$/.test(trimmed) ||
      /^(?:trân trọng|best regards|kind regards|regards|thân mến|chân thành cảm ơn)[,!\s]*$/i.test(trimmed) ||
      /^(?:hotline|tổng đài|cskh|văn phòng|trụ sở|unsubscribe|hủy đăng ký|bản tin quảng cáo)\s*:/i.test(trimmed) ||
      /^this is a notification that a contact form was submitted/i.test(trimmed) ||
      /^thông báo biểu mẫu liên hệ/i.test(trimmed)
    ) {
      break;
    }
    kept.push(line);
  }
  return kept.join('\n').trim();
}

export function isLikelyLeadEmail(params: {
  fromEmail: string;
  subject: string;
  bodyText: string;
  hasPhoneInMainBody: boolean;
  onlyLeadKeywords: boolean;
}): {
  isLead: boolean;
  hasDemandKeyword: boolean;
  reasonCode: string;
  reasonDetail: string;
} {
  const fromLower = params.fromEmail.toLowerCase();
  if (AUTOMATED_SENDER_PATTERNS.some((pat) => fromLower.includes(pat))) {
    return {
      isLead: false,
      hasDemandKeyword: false,
      reasonCode: 'AUTOMATED_SENDER',
      reasonDetail: `Bỏ qua thư tự động/hệ thống từ ${params.fromEmail}.`,
    };
  }

  const mainBody = stripSignatureAndPromoFooter(params.bodyText);
  const haystack = `${params.subject}\n${mainBody}`.toLowerCase();

  if (PROMO_OR_SYSTEM_SUBJECT_PATTERNS.some((pat) => haystack.includes(pat))) {
    return {
      isLead: false,
      hasDemandKeyword: false,
      reasonCode: 'PROMO_OR_SYSTEM_MAIL',
      reasonDetail: 'Bỏ qua thư quảng cáo, bản tin, OTP hoặc thông báo hệ thống.',
    };
  }

  const hasDemandKeyword = LEAD_KEYWORDS.some((kw) => haystack.includes(kw));

  if (!params.onlyLeadKeywords) {
    return {
      isLead: true,
      hasDemandKeyword,
      reasonCode: 'KEYWORD_FILTER_DISABLED',
      reasonDetail: 'Tiếp nhận trực tiếp vì đang tắt bộ lọc từ khóa.',
    };
  }

  // U01: Không coi mọi thư có SĐT là Lead; phải có nội dung nhu cầu rõ ràng ngoài chữ ký quảng cáo.
  if (hasDemandKeyword && params.hasPhoneInMainBody) {
    return {
      isLead: true,
      hasDemandKeyword: true,
      reasonCode: 'DIRECT_INQUIRY_WITH_PHONE_AND_DEMAND',
      reasonDetail: 'Khách hỏi trực tiếp có SĐT trong nội dung chính và từ khóa nhu cầu sản phẩm/báo giá.',
    };
  }

  if (hasDemandKeyword) {
    return {
      isLead: true,
      hasDemandKeyword: true,
      reasonCode: 'DIRECT_INQUIRY_DEMAND_ONLY',
      reasonDetail: 'Khách hỏi trực tiếp có từ khóa nhu cầu nhưng chưa có SĐT trong nội dung (cần kiểm tra).',
    };
  }

  return {
    isLead: false,
    hasDemandKeyword: false,
    reasonCode: params.hasPhoneInMainBody ? 'PHONE_WITHOUT_DEMAND' : 'NO_DEMAND_OR_FORM',
    reasonDetail: params.hasPhoneInMainBody
      ? 'Thư chỉ có SĐT nhưng không có cấu trúc form hoặc nội dung nhu cầu LED/báo giá.'
      : 'Thư không chứa cấu trúc form và không có từ khóa nhu cầu sản phẩm/báo giá.',
  };
}

export function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => (h.name || '').toLowerCase() === target)?.value || '';
}

const globalForGmailSync = globalThis as typeof globalThis & {
  __gmailSyncInFlight?: Promise<GmailSyncRunResult> | null;
  __gmailAutoSyncPollerStarted?: boolean;
  __gmailLastAutoAttemptMs?: number;
  __gmailPollRunning?: boolean;
};

