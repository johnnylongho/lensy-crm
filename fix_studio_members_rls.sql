-- ==============================================================================
-- CẤP QUYỀN RLS CHO CHỦ STUDIO XEM & PHÊ DUYỆT YÊU CẦU GIA NHẬP (LENSY CRM)
-- Chạy đoạn script này trong SQL Editor trên Supabase Dashboard
-- ==============================================================================

-- 1. Đảm bảo các cột mở rộng trên studio_members tồn tại
ALTER TABLE studio_members ADD COLUMN IF NOT EXISTS facebook_url TEXT;
ALTER TABLE studio_members ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT false;

-- 2. Bật RLS trên studio_members và cấp quyền chuẩn
ALTER TABLE studio_members ENABLE ROW LEVEL SECURITY;

-- Cho phép thành viên tự xem/tạo/hủy yêu cầu của chính mình
DROP POLICY IF EXISTS "studio_members_self_select" ON studio_members;
CREATE POLICY "studio_members_self_select"
  ON studio_members FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "studio_members_self_insert" ON studio_members;
CREATE POLICY "studio_members_self_insert"
  ON studio_members FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "studio_members_self_delete" ON studio_members;
CREATE POLICY "studio_members_self_delete"
  ON studio_members FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- QUAN TRỌNG: Cho phép Chủ Studio (owner_id = auth.uid()) xem, duyệt, sửa, xóa mọi thành viên / yêu cầu pending của Studio mình
DROP POLICY IF EXISTS "studio_members_owner_all" ON studio_members;
CREATE POLICY "studio_members_owner_all"
  ON studio_members FOR ALL
  TO authenticated
  USING (
    studio_id IN (
      SELECT id FROM studios WHERE owner_id = auth.uid()
    )
  )
  WITH CHECK (
    studio_id IN (
      SELECT id FROM studios WHERE owner_id = auth.uid()
    )
  );

-- 3. Cho phép các tài khoản đã đăng nhập đọc thông tin cơ bản của nhau trong public.users (để Chủ Studio thấy tên/SĐT/email của người xin gia nhập)
DROP POLICY IF EXISTS "users_authenticated_read_basic" ON users;
CREATE POLICY "users_authenticated_read_basic"
  ON users FOR SELECT
  TO authenticated
  USING (true);

-- 4. Nạp lại Schema Cache của Supabase
NOTIFY pgrst, 'reload schema';
