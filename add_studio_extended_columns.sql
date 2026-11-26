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
ALTER TABLE studios ADD COLUMN IF NOT EXISTS invite_code TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS slug TEXT;

-- Backfill invite_code cho các Studio cũ chưa có mã mời
UPDATE studios
SET invite_code = UPPER(SUBSTRING(REGEXP_REPLACE(COALESCE(name, 'LENSY'), '[^a-zA-Z0-9]', '', 'g'), 1, 6)) || '-' || UPPER(SUBSTRING(id::text, 1, 4))
WHERE invite_code IS NULL OR TRIM(invite_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS studios_invite_code_unique_idx ON studios (invite_code) WHERE invite_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS studios_slug_unique_idx ON studios (slug) WHERE slug IS NOT NULL;

-- 2. Tự động thông báo Supabase PostgREST nạp lại Schema Cache ngay lập tức
NOTIFY pgrst, 'reload schema';
