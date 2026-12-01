-- ==============================================================================
-- ĐỒNG BỘ TELEGRAM STUDIO LÊN DATABASE & BẢNG THÔNG BÁO NỘI BỘ EKIP (LENSY CRM)
-- Chạy script này trong SQL Editor trên Supabase Dashboard
-- ==============================================================================

-- 1. Bổ sung cột lưu cấu hình Telegram Bot trực tiếp trên bảng studios (đồng bộ mọi thiết bị & thành viên)
ALTER TABLE studios ADD COLUMN IF NOT EXISTS telegram_bot_token TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS telegram_enabled BOOLEAN DEFAULT false;
ALTER TABLE studios ADD COLUMN IF NOT EXISTS telegram_settings JSONB DEFAULT '{}'::jsonb;

-- 2. Bổ sung cột lưu Telegram cá nhân cho Freelancer / Nhân sự trên bảng users
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_bot_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_username TEXT;

-- 3. Tạo bảng studio_announcements (Bảng tin thông báo từ Quản lý Studio gửi xuống Ekip)
CREATE TABLE IF NOT EXISTS studio_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id UUID NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  is_urgent BOOLEAN DEFAULT false,
  sender_id UUID,
  sender_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS studio_announcements_studio_id_created_idx
  ON studio_announcements (studio_id, created_at DESC);

ALTER TABLE studio_announcements ENABLE ROW LEVEL SECURITY;

-- Chủ Studio có toàn quyền quản lý thông báo của Studio mình
DROP POLICY IF EXISTS "studio_announcements_owner_all" ON studio_announcements;
CREATE POLICY "studio_announcements_owner_all"
  ON studio_announcements FOR ALL
  TO authenticated
  USING (
    studio_id IN (SELECT id FROM studios WHERE owner_id = auth.uid())
  )
  WITH CHECK (
    studio_id IN (SELECT id FROM studios WHERE owner_id = auth.uid())
  );

-- Thành viên Ekip đã được duyệt (status = 'approved') được xem thông báo của Studio mình
DROP POLICY IF EXISTS "studio_announcements_member_select" ON studio_announcements;
CREATE POLICY "studio_announcements_member_select"
  ON studio_announcements FOR SELECT
  TO authenticated
  USING (
    studio_id IN (
      SELECT studio_id FROM studio_members
      WHERE user_id = auth.uid() AND status = 'approved'
    )
  );

-- 4. Đảm bảo quyền RLS cho bảng gears: Freelancer quản lý máy cá nhân, Ekip Studio được xem kho máy chung
ALTER TABLE gears ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "gears_owner_or_freelancer_all" ON gears;
CREATE POLICY "gears_owner_or_freelancer_all"
  ON gears FOR ALL
  TO authenticated
  USING (
    photographer_id = auth.uid()
    OR studio_id IN (SELECT id FROM studios WHERE owner_id = auth.uid())
  )
  WITH CHECK (
    photographer_id = auth.uid()
    OR studio_id IN (SELECT id FROM studios WHERE owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "gears_studio_member_select" ON gears;
CREATE POLICY "gears_studio_member_select"
  ON gears FOR SELECT
  TO authenticated
  USING (
    studio_id IN (
      SELECT studio_id FROM studio_members
      WHERE user_id = auth.uid() AND status = 'approved'
    )
  );

-- 5. Nạp lại Schema Cache
NOTIFY pgrst, 'reload schema';
