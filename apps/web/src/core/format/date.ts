const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

function toValidDate(input: Date | string | number): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Định dạng ngày theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), an toàn cho SSR hydration.
 */
export function formatVnDate(
  input: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = toValidDate(input);
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      ...options,
      timeZone: VN_TIME_ZONE,
    }).format(date);
  } catch {
    return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

/**
 * Định dạng giờ:phút theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), an toàn cho SSR hydration.
 */
export function formatVnTime(
  input: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = toValidDate(input);
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      ...options,
      timeZone: VN_TIME_ZONE,
    }).format(date);
  } catch {
    return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(11, 16);
  }
}

/**
 * Định dạng ngày và giờ theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), an toàn cho SSR hydration.
 */
export function formatVnDateTime(
  input: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = toValidDate(input);
  if (!date) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...options,
      timeZone: VN_TIME_ZONE,
    }).format(date);
  } catch {
    const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString();
    return `${shifted.slice(0, 10)} ${shifted.slice(11, 16)}`;
  }
}

/**
 * Lấy giờ hiện tại (0-23) theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), tránh lệch SSR vs client.
 */
export function getVnHour(input: Date | string | number = new Date()): number {
  const date = toValidDate(input) ?? new Date();
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: VN_TIME_ZONE,
    }).format(date);
    const parsed = Number.parseInt(hourStr, 10);
    if (Number.isFinite(parsed)) {
      return parsed % 24;
    }
  } catch {
    // fallback below
  }
  return (date.getUTCHours() + 7) % 24;
}
