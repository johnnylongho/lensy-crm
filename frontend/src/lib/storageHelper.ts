/**
 * storageHelper.ts - Tiện ích nén ảnh và lưu trữ LocalStorage an toàn (Chống lỗi Exceeded Quota 5MB)
 */

/**
 * Nén file ảnh trực tiếp trên Canvas client trước khi chuyển sang base64
 * Giảm kích thước ảnh từ 3MB - 8MB xuống chỉ còn 80KB - 200KB mà vẫn giữ độ nét cao
 */
export const compressImageFile = (
  file: File,
  maxWidth = 1400,
  maxHeight = 700,
  quality = 0.75
): Promise<string> => {
  return new Promise((resolve, reject) => {
    // Nếu file là SVG thì không cần nén qua canvas
    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // Tính toán tỷ lệ co ảnh theo khung tối đa
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }

        // Bật làm mịn ảnh
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Với logo PNG nhỏ thì giữ PNG, ảnh cover hoặc ảnh lớn nén bằng JPEG để tối ưu dung lượng
        const isSmallPng = file.type === 'image/png' && width <= 400 && height <= 400;
        const mimeType = isSmallPng ? 'image/png' : 'image/jpeg';
        const compressedDataUrl = canvas.toDataURL(mimeType, quality);
        resolve(compressedDataUrl);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
};

/**
 * Lưu vào LocalStorage an toàn với cơ chế tự động dọn rác và bắt lỗi QuotaExceeded
 * Đảm bảo ứng dụng KHÔNG BAO GIỜ bị crash khi LocalStorage đạt giới hạn 5MB
 */
export const safeSetLocalStorage = (key: string, value: string): boolean => {
  if (typeof window === 'undefined') return false;

  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err: any) {
    console.warn(`[Storage Quota] Không thể ghi "${key}" (${Math.round(value.length / 1024)}KB) vào localStorage:`, err);
    try {
      // 1. Dọn dẹp các cache ảnh base64 khổng lồ đã lưu trước đây để giải phóng bộ nhớ
      const keysToClean: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('lensy_studio_cover_') || k.startsWith('lensy_current_studio_cover') || k.startsWith('lensy_studio_meta_') || k.startsWith('lensy_fb_'))) {
          const val = localStorage.getItem(k);
          // Nếu giá trị chiếm trên 200KB thì dọn dẹp
          if (val && val.length > 200 * 1024) {
            keysToClean.push(k);
          }
        }
      }
      keysToClean.forEach(k => {
        try { localStorage.removeItem(k); } catch {}
      });

      // 2. Thử ghi lại nếu kích thước hợp lý (< 600KB)
      if (value.length < 600 * 1024) {
        localStorage.setItem(key, value);
        return true;
      }
    } catch (cleanupErr) {
      console.warn('[Storage Quota] Không thể dọn dẹp cache cũ, bỏ qua ghi LocalStorage:', cleanupErr);
    }
    // Trả về false nhưng KHÔNG throw error làm đứt gãy luồng Save của React
    return false;
  }
};

/**
 * Đọc LocalStorage an toàn
 */
export const safeGetLocalStorage = (key: string, fallback: string | null = null): string | null => {
  if (typeof window === 'undefined') return fallback;
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

/**
 * Xóa mục trong LocalStorage an toàn
 */
export const safeRemoveLocalStorage = (key: string): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {}
};

