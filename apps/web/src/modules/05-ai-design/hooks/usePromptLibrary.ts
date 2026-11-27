'use client';

import { useState } from 'react';

export interface PromptLibraryItem {
  id: string;
  title: string;
  prompt: string;
  category: 'tao_anh' | 'tao_poster' | 'tu_van';
  createdAt: string;
}

const STORAGE_PROMPT_LIBRARY_KEY = 'tt_studio_prompt_library_v1';

const DEFAULT_PROMPT_LIBRARY_TEMPLATES: PromptLibraryItem[] = [
  {
    id: 'tpl-1',
    title: 'Phối cảnh Màn hình LED Mặt tiền Tòa nhà (Vách cong / Đa giác)',
    prompt:
      '@TaoAnh: Ghép màn hình LED Outdoor P4 bo cong ôm sát mặt dựng tòa nhà theo các điểm chạm đã chấm, hiển thị nội dung sắc nét, kèm đường gióng kích thước kỹ thuật (mm) màu xanh',
    category: 'tao_anh',
    createdAt: 'Mẫu chuẩn Toàn Trung',
  },
  {
    id: 'tpl-2',
    title: 'Phối cảnh Màn hình LED Hội trường / Phòng họp Cao cấp',
    prompt:
      '@TaoAnh: Ghép màn hình LED Indoor P2.0 siêu mịn vào khung 4 điểm trên vách chính hội trường, viền hợp kim titan mỏng, ánh sáng hắt trần sang trọng, kèm thông số kích thước mm',
    category: 'tao_anh',
    createdAt: 'Mẫu chuẩn Toàn Trung',
  },
  {
    id: 'tpl-3',
    title: 'Bản vẽ Cận cảnh Đường gióng Kỹ thuật (Đơn vị mm)',
    prompt:
      '@TaoAnh: Cận cảnh chi tiết màn hình LED tại vị trí chấm điểm kèm đầy đủ đường gióng kích thước chiều ngang, chiều cao, độ cao đáy cách sàn và khoảng cách trụ theo đơn vị mm',
    category: 'tao_anh',
    createdAt: 'Mẫu chuẩn Toàn Trung',
  },
  {
    id: 'tpl-4',
    title: 'Thiết kế Banner / Poster Tuyển sinh & Sự kiện (Tông Đỏ Vàng)',
    prompt:
      '@TaoAnhPoster: Thiết kế Banner LED quảng cáo tông đỏ vàng rực rỡ, bố cục hiện đại, tiêu đề lớn nổi bật ở trung tâm, kèm thông tin ưu đãi và hotline bên dưới',
    category: 'tao_poster',
    createdAt: 'Mẫu chuẩn Toàn Trung',
  },
  {
    id: 'tpl-5',
    title: 'Thiết kế Poster Doanh nghiệp / Showroom Công nghệ (Xanh Navy)',
    prompt:
      '@TaoAnhPoster: Thiết kế Poster màn hình LED 16:9 phong cách công nghệ cao cấp tông xanh dương đậm & trắng, hiệu ứng ánh sáng LED hiện đại, tôn vinh thương hiệu Toàn Trung',
    category: 'tao_poster',
    createdAt: 'Mẫu chuẩn Toàn Trung',
  },
  {
    id: 'tpl-6',
    title: 'Phân tích Ảnh khảo sát & Đề xuất Cấu hình Cabinet ($0)',
    prompt:
      'Phân tích ảnh công trình hiện tại và các điểm chạm đã chấm, tư vấn khoảng cách nhìn, độ phân giải, số lượng cabinet tối ưu và viết sẵn câu lệnh @TaoAnh',
    category: 'tu_van',
    createdAt: 'Mẫu chuẩn Toàn Trung',
  },
];

/**
 * Manages the M05 saved prompt library modal state and localStorage persistence.
 */
export function usePromptLibrary() {
  const [showPromptLibraryModal, setShowPromptLibraryModal] = useState(false);
  const [promptLibCategoryFilter, setPromptLibCategoryFilter] = useState<
    'all' | 'tao_anh' | 'tao_poster' | 'tu_van'
  >('all');
  const [newSavedPromptTitle, setNewSavedPromptTitle] = useState('');
  const [newSavedPromptText, setNewSavedPromptText] = useState('');
  const [newSavedPromptCat, setNewSavedPromptCat] = useState<'tao_anh' | 'tao_poster' | 'tu_van'>(
    'tao_anh'
  );
  const [editingPromptId, setEditingPromptId] = useState<string | null>(null);
  const [promptLibrary, setPromptLibrary] = useState<PromptLibraryItem[]>(() => {
    if (typeof window === 'undefined') return DEFAULT_PROMPT_LIBRARY_TEMPLATES;
    try {
      const saved = window.localStorage.getItem(STORAGE_PROMPT_LIBRARY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return DEFAULT_PROMPT_LIBRARY_TEMPLATES;
  });

  const savePromptLibraryToStorage = (nextList: PromptLibraryItem[]) => {
    setPromptLibrary(nextList);
    try {
      window.localStorage.setItem(STORAGE_PROMPT_LIBRARY_KEY, JSON.stringify(nextList));
    } catch {
      // ignore storage error
    }
  };

  return {
    showPromptLibraryModal,
    setShowPromptLibraryModal,
    promptLibCategoryFilter,
    setPromptLibCategoryFilter,
    newSavedPromptTitle,
    setNewSavedPromptTitle,
    newSavedPromptText,
    setNewSavedPromptText,
    newSavedPromptCat,
    setNewSavedPromptCat,
    editingPromptId,
    setEditingPromptId,
    promptLibrary,
    savePromptLibraryToStorage,
  };
}
