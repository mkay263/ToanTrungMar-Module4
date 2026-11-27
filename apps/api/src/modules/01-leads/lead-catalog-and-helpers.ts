import { prisma } from '@toantrung/database';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import {
  hasBaPermission,
  type CreateProductCatalogItemDto,
  type ProductCatalogDto,
  type ProductGroupOptionDto,
  type SessionUserDto,
  type UpdateProductCatalogItemDto,
} from '@toantrung/contracts';

export function normalizeVietnamPhone(raw: string): {
  normalizedPhone: string;
  isUnstandardized: boolean;
} {
  const cleaned = (raw || '')
    .trim()
    .replace(/[\s.\-()]/g, '')
    .replace(/^\+84/, '0')
    .replace(/^84(?=\d{9,10}$)/, '0');
  const isValid = /^0[235789]\d{8,9}$/.test(cleaned);
  return {
    normalizedPhone: isValid ? cleaned : raw.trim(),
    isUnstandardized: !isValid,
  };
}

export function normalizeLookupText(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\b(cong ty|cty|tnhh|co phan|cp|tap doan|doanh nghiep|chi nhanh)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildNormalizedLookupKey(
  companyName?: string | null,
  projectName?: string | null,
): string | null {
  const c = normalizeLookupText(companyName);
  const p = normalizeLookupText(projectName);
  if (!c && !p) return null;
  return `${c}|${p}`;
}

export function shouldAnonymizeLeadForRole(roleCode: SessionUserDto['roleCode']): boolean {
  return roleCode === 'MKT_STAFF' || roleCode === 'MKT_LEAD' || roleCode === 'ADS';
}

export function canViewPrivateQuoteFinancials(roleCode: SessionUserDto['roleCode']): boolean {
  return (
    roleCode === 'BOD' ||
    roleCode === 'ADMIN' ||
    roleCode === 'SALES_LEAD' ||
    roleCode === 'SALES'
  );
}

export function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return '***';
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`;
}

export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

const SETTING_KEY_PRODUCT_GROUP_LABELS = 'lead_product_group_labels_v1';
export const DEFAULT_PRODUCT_GROUP_LABELS: Record<string, string> = {
  led_screen: 'Màn hình LED',
  electronic_board: 'Bảng điện tử & Hiển thị số',
  other: 'Dịch vụ / Nhu cầu khác',
};

export function mapProductCategory(group: string): ProductCatalogDto['category'] {
  if (group === 'led_screen') return 'MAN_HINH_LED';
  if (group === 'electronic_board') return 'BANG_DIEN_TU';
  return 'KHAC';
}

export function slugifyCatalogIdentifier(raw: string, separator: '_' | '-', maxLen = 48): string {
  const clean = (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, separator)
    .replace(new RegExp(`^\\${separator}+|\\${separator}+$`, 'g'), '');
  return clean.slice(0, maxLen);
}

export async function loadProductGroupLabels(): Promise<Record<string, string>> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: SETTING_KEY_PRODUCT_GROUP_LABELS },
  });
  if (!row?.value) return { ...DEFAULT_PRODUCT_GROUP_LABELS };
  try {
    const parsed = JSON.parse(row.value) as Record<string, unknown>;
    const merged: Record<string, string> = { ...DEFAULT_PRODUCT_GROUP_LABELS };
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        merged[k] = v.trim();
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_PRODUCT_GROUP_LABELS };
  }
}

export async function saveCustomProductGroupLabel(
  groupKey: string,
  label: string,
  updatedById?: number,
): Promise<Record<string, string>> {
  const current = await loadProductGroupLabels();
  const trimmedLabel = label.trim();
  if (trimmedLabel) {
    current[groupKey] = trimmedLabel;
    await prisma.systemSetting.upsert({
      where: { key: SETTING_KEY_PRODUCT_GROUP_LABELS },
      create: {
        key: SETTING_KEY_PRODUCT_GROUP_LABELS,
        value: JSON.stringify(current),
        updatedById: updatedById ?? null,
      },
      update: {
        value: JSON.stringify(current),
        updatedById: updatedById ?? null,
      },
    });
  }
  return current;
}

export function mapProductCatalogRow(
  p: {
    id: number;
    productCode: string;
    productName: string;
    categoryGroup: string;
    unit: string;
    isActive: boolean;
  },
  labels: Record<string, string>,
): ProductCatalogDto {
  return {
    id: p.id,
    productCode: p.productCode,
    productName: p.productName,
    category: mapProductCategory(p.categoryGroup),
    categoryGroup: p.categoryGroup,
    categoryGroupLabel: labels[p.categoryGroup] || p.categoryGroup,
    unit: p.unit,
    isActive: p.isActive,
  };
}

const globalForLeadSeq = globalThis as unknown as {
  __toantrungLeadSeqCounter?: number;
};

export async function generateNextLeadCode(): Promise<string> {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const baseCount = await prisma.lead.count();
  for (let attempt = 0; attempt < 25; attempt++) {
    globalForLeadSeq.__toantrungLeadSeqCounter = ((globalForLeadSeq.__toantrungLeadSeqCounter ?? 0) + 1) % 9000;
    const seqNum = baseCount + 1 + attempt + (attempt > 0 ? globalForLeadSeq.__toantrungLeadSeqCounter % 97 : 0);
    const seq = String(seqNum).padStart(4, '0');
    const candidate = `TT-${yy}${mm}-${seq}`;
    const collision = await prisma.lead.findUnique({
      where: { leadCode: candidate },
      select: { id: true },
    });
    if (!collision) return candidate;
  }
  const fallbackRand = String(Math.floor(1000 + Math.random() * 8999));
  return `TT-${yy}${mm}-${fallbackRand}`;
}

export function assertLeadMutationScope(
  actor: SessionUserDto,
  existing: { assignedSalesId: number | null; createdByUserId: number | null },
) {
  if (hasBaPermission(actor.roleCode, 'LEAD_VIEW_ALL')) {
    return;
  }
  const isOwner =
    existing.assignedSalesId !== null
      ? existing.assignedSalesId === actor.id
      : existing.createdByUserId === actor.id;
  if (!isOwner) {
    throw new Error('Bạn chỉ được phép thao tác trên hồ sơ Lead do chính mình phụ trách.');
  }
}

/**
 * UC01 & UC02 5.2: Công tắc Online / Đang nhận Lead cho Nhân viên Kinh doanh
 */
export async function setSalesReceivingStatus(actor: SessionUserDto, isReceivingLeads: boolean) {
  const updated = await prisma.user.update({
    where: { id: actor.id },
    data: { isReceivingLeads },
    select: { id: true, fullName: true, isReceivingLeads: true },
  });
  return updated;
}

export async function listProductCatalogWithGroups(includeInactive = false): Promise<{
  products: ProductCatalogDto[];
  groups: ProductGroupOptionDto[];
}> {
  const [rows, labels] = await Promise.all([
    prisma.product.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ id: 'asc' }],
    }),
    loadProductGroupLabels(),
  ]);

  const products = rows.map((p) => mapProductCatalogRow(p, labels));
  const groupKeys = Array.from(
    new Set([...Object.keys(DEFAULT_PRODUCT_GROUP_LABELS), ...Object.keys(labels), ...rows.map((r) => r.categoryGroup)]),
  );
  const groups: ProductGroupOptionDto[] = groupKeys.map((groupKey) => ({
    groupKey,
    label: labels[groupKey] || groupKey,
    category: mapProductCategory(groupKey),
    productCount: products.filter((p) => p.categoryGroup === groupKey && p.isActive).length,
  }));

  return { products, groups };
}

export async function createProductCatalogItem(
  actor: SessionUserDto,
  input: CreateProductCatalogItemDto,
): Promise<{ product: ProductCatalogDto; groups: ProductGroupOptionDto[] }> {
  if (!hasBaPermission(actor.roleCode, 'SYSTEM_USER_ADMIN')) {
    throw new Error('FORBIDDEN: Chỉ Quản trị viên mới được phép thêm hoặc chỉnh sửa danh mục sản phẩm.');
  }

  const normalizedGroupKey =
    input.categoryGroup in DEFAULT_PRODUCT_GROUP_LABELS
      ? input.categoryGroup
      : slugifyCatalogIdentifier(input.categoryGroup, '_', 48).toLowerCase();

  if (!normalizedGroupKey) {
    throw new Error('Mã nhóm sản phẩm không hợp lệ.');
  }

  const groupLabelToSave =
    input.categoryGroupLabel?.trim() ||
    (!(normalizedGroupKey in DEFAULT_PRODUCT_GROUP_LABELS) ? input.categoryGroup.trim() : '');
  if (groupLabelToSave) {
    await saveCustomProductGroupLabel(normalizedGroupKey, groupLabelToSave, actor.id);
  }

  const cleanName = input.productName.trim();
  const sameGroupItems = await prisma.product.findMany({
    where: { categoryGroup: normalizedGroupKey },
    select: { id: true, productName: true },
  });
  if (sameGroupItems.some((item) => item.productName.trim().toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(`Sản phẩm "${cleanName}" đã có trong nhóm này. Bạn có thể bật hoặc sửa trực tiếp mục hiện có.`);
  }

  let baseCode = input.productCode?.trim()
    ? slugifyCatalogIdentifier(input.productCode, '_', 48).toUpperCase()
    : slugifyCatalogIdentifier(cleanName, '_', 48).toUpperCase();
  if (!baseCode) {
    baseCode = `SP_${Date.now()}`;
  }

  const existingCode = await prisma.product.findUnique({ where: { productCode: baseCode } });
  let finalCode = baseCode;
  if (existingCode) {
    if (input.productCode?.trim()) {
      throw new Error(`Mã sản phẩm "${baseCode}" đã tồn tại.`);
    }
    finalCode = `${baseCode.slice(0, 42)}_${Date.now().toString().slice(-4)}`;
  }

  const created = await prisma.product.create({
    data: {
      categoryGroup: normalizedGroupKey,
      productCode: finalCode,
      productName: cleanName,
      unit: input.unit?.trim() || 'm2',
      isActive: true,
    },
  });

  bumpDomainRevisions(['leads', 'reports', 'tracking', 'design'], 'product_catalog_created');
  const catalog = await listProductCatalogWithGroups(true);
  const createdDto = catalog.products.find((p) => p.id === created.id) || mapProductCatalogRow(created, await loadProductGroupLabels());
  return { product: createdDto, groups: catalog.groups };
}

export async function updateProductCatalogItem(
  actor: SessionUserDto,
  input: UpdateProductCatalogItemDto,
): Promise<{ product: ProductCatalogDto; groups: ProductGroupOptionDto[] }> {
  if (!hasBaPermission(actor.roleCode, 'SYSTEM_USER_ADMIN')) {
    throw new Error('FORBIDDEN: Chỉ Quản trị viên mới được phép cập nhật danh mục sản phẩm.');
  }

  const existing = await prisma.product.findUnique({ where: { id: input.productId } });
  if (!existing) {
    throw new Error('Không tìm thấy sản phẩm trong danh mục.');
  }

  let nextGroup = existing.categoryGroup;
  if (input.categoryGroup) {
    nextGroup =
      input.categoryGroup in DEFAULT_PRODUCT_GROUP_LABELS
        ? input.categoryGroup
        : slugifyCatalogIdentifier(input.categoryGroup, '_', 48).toLowerCase() || existing.categoryGroup;
  }
  if (input.categoryGroupLabel?.trim()) {
    await saveCustomProductGroupLabel(nextGroup, input.categoryGroupLabel.trim(), actor.id);
  }

  const updated = await prisma.product.update({
    where: { id: input.productId },
    data: {
      ...(input.productName?.trim() ? { productName: input.productName.trim() } : {}),
      ...(input.categoryGroup ? { categoryGroup: nextGroup } : {}),
      ...(input.unit?.trim() ? { unit: input.unit.trim() } : {}),
      ...(typeof input.isActive === 'boolean' ? { isActive: input.isActive } : {}),
    },
  });

  bumpDomainRevisions(['leads', 'reports', 'tracking', 'design'], 'product_catalog_updated');
  const catalog = await listProductCatalogWithGroups(true);
  const updatedDto = catalog.products.find((p) => p.id === updated.id) || mapProductCatalogRow(updated, await loadProductGroupLabels());
  return { product: updatedDto, groups: catalog.groups };
}
