-- ==============================================================================
-- BỔ SUNG CÁC CỘT MỞ RỘNG CHO BẢNG STUDIOS (LENSY CRM)
-- Chạy đoạn script này trong mục SQL Editor trên trang quản trị Supabase
-- ==============================================================================

-- 1. Bổ sung các cột lưu thông tin liên hệ và hình ảnh của Studio
ALTER TABLE studios ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS facebook_url TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS cover_url TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS cover_image TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS tax_code TEXT;

-- 2. Tự động thông báo Supabase PostgREST nạp lại Schema Cache ngay lập tức
NOTIFY pgrst, 'reload schema';
