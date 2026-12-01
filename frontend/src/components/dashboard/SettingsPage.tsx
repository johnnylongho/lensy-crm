import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { Studio, StudioMember, AccountType, UserRole } from '../../types';
import { ToastPopup } from '../common/ToastPopup';
import {
  Settings,
  Building2,
  User,
  CreditCard,
  AtSign,
  Phone,
  Save,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Copy,
  ArrowLeft,
  Loader2,
  ShieldCheck,
  Sparkles,
  Search,
  Upload,
  Clock,
  XCircle,
  LogOut,
  Camera,
  Globe,
  BadgeCheck,
  Crown,
  KeyRound,
  Lock,
  Zap,
  Send,
} from 'lucide-react';

import { POPULAR_VIETNAMESE_BANKS } from '../../utils/vietqr';
import {
  getTelegramConfig,
  saveTelegramConfig,
  testTelegramConnection,
} from '../../lib/telegramNotifier';

const POPULAR_BANKS = POPULAR_VIETNAMESE_BANKS.map(b => b.name);

export const SettingsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCopiedLink, setIsCopiedLink] = useState(false);
  const {
    currentStudio,
    accountType: workspaceAccountType,
    role: workspaceRole,
    isStudioAdmin,
    isStudioMember,
    isFreelancer,
    switchAccountType,
    refreshWorkspace: refreshGlobalWorkspace,
  } = useWorkspace();

  // Helper hàm xác định vai trò thực tế ngay lập tức từ payload user & Context (Tránh default sai về Freelancer)
  const resolveActualAccountType = (): AccountType => {
    const rawType =
      (user as any)?.account_type ||
      user?.user_metadata?.account_type ||
      workspaceAccountType;
    if (rawType === 'studio_admin' || rawType === 'manager') return 'studio_admin';
    if (rawType === 'studio_member' || rawType === 'member') return 'studio_member';
    if (isStudioAdmin) return 'studio_admin';
    if (isStudioMember) return 'studio_member';
    return (rawType as AccountType) || 'freelancer';
  };

  const resolveActualUserRole = (type: AccountType): UserRole => {
    if (type === 'studio_admin') return 'manager';
    if (type === 'studio_member') return 'member';
    return 'freelancer';
  };

  // 1. ĐỒNG BỘ DEFAULT VALUE CỦA RADIO BUTTONS BẰNG GIÁ TRỊ THỰC TẾ NGAY KHI MOUNT
  const initialResolvedType = resolveActualAccountType();
  const [userRole, setUserRole] = useState<UserRole>(() => resolveActualUserRole(initialResolvedType));
  const [accountType, setAccountType] = useState<AccountType>(() => initialResolvedType);

  // Lắng nghe và đồng bộ hóa state radio button ngay khi user hoặc workspace context có dữ liệu
  useEffect(() => {
    const actualType = resolveActualAccountType();
    setAccountType(actualType);
    setUserRole(resolveActualUserRole(actualType));
  }, [user, workspaceAccountType, isStudioAdmin, isStudioMember]);
  const [studioName, setStudioName] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [isVerified, setIsVerified] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [bankName, setBankName] = useState('MB Bank (Quân Đội)');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');

  // Studio Membership & Search State
  const [currentMembership, setCurrentMembership] = useState<StudioMember | null>(null);
  const [studioSearchQuery, setStudioSearchQuery] = useState('');
  const [studioSearchResults, setStudioSearchResults] = useState<Studio[]>([]);
  const [selectedStudioToJoin, setSelectedStudioToJoin] = useState<Studio | null>(null);
  const [isSearchingStudios, setIsSearchingStudios] = useState(false);
  const [isJoiningStudio, setIsJoiningStudio] = useState(false);

  // Personal Telegram Bot state (cho Freelancer & Thành viên)
  const [tgBotToken, setTgBotToken] = useState(() => getTelegramConfig(null).botToken);
  const [tgChatId, setTgChatId] = useState(() => getTelegramConfig(null).chatId);
  const [tgEnabled, setTgEnabled] = useState(() => getTelegramConfig(null).isEnabled);
  const [isTestingTg, setIsTestingTg] = useState(false);

  // Toast state
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // 1. Fetch dữ liệu profile người dùng & tư cách thành viên studio
  const fetchUserProfile = async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      if (isSupabaseConfigured) {
        // Fetch user info
        const { data, error } = await supabase
          .from('users')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();

        if (error) {
          console.error('Lỗi khi fetch profile:', error);
          setToast({
            type: 'error',
            message: 'Không thể tải thông tin cài đặt: ' + error.message,
          });
        } else if (data) {
          // Đồng bộ với dữ liệu trả về từ Supabase DB
          const resolvedType: AccountType =
            (data.account_type as AccountType) ||
            (data.role === 'manager' ? 'studio_admin' : data.role === 'member' ? 'studio_member' : resolveActualAccountType());
          const resolvedRole: UserRole = resolveActualUserRole(resolvedType);
          setUserRole(resolvedRole);
          setAccountType(resolvedType);
          const emailFallbackSlug = (user.email ? user.email.split('@')[0] : '')
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '');
          setStudioName(data.studio_name || (user.user_metadata?.studio_name as string) || '');
          setUsername(data.username || (user.user_metadata?.username as string) || emailFallbackSlug);
          setFullName(data.full_name || (user.user_metadata?.full_name as string) || '');
          setPhone(data.phone || '');
          setAvatarUrl(data.avatar_url || '');
          setFacebookUrl(data.facebook_url || '');
          setIsVerified(Boolean(data.is_verified));
          setBankName(
            data.bank_name === 'MB Bank' || data.bank_name === 'MBBank'
              ? 'MB Bank (Quân Đội)'
              : data.bank_name || 'MB Bank (Quân Đội)'
          );
          setBankAccountNumber(data.bank_account_number || '');
          setBankAccountName(data.bank_account_name || '');

          // Tra cứu thông tin membership nếu có
          const { data: memberData } = await supabase
            .from('studio_members')
            .select(`
              id,
              studio_id,
              user_id,
              role,
              status,
              created_at,
              updated_at,
              studios:studio_id (
                id,
                name,
                logo_url,
                verified_status,
                owner_id
              )
            `)
            .eq('user_id', user.id)
            .maybeSingle();

          if (memberData) {
            setCurrentMembership({
              id: memberData.id,
              studio_id: memberData.studio_id,
              user_id: memberData.user_id,
              role: memberData.role,
              status: memberData.status,
              created_at: memberData.created_at,
              updated_at: memberData.updated_at,
              studio: (memberData as any).studios,
            });
          } else {
            setCurrentMembership(null);
          }
        } else {
          // User mới chưa có bản ghi trong bảng users -> nạp từ auth metadata & email
          const emailFallbackSlug = (user.email ? user.email.split('@')[0] : 'user')
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '');
          const resolvedType = resolveActualAccountType();
          setUserRole(resolveActualUserRole(resolvedType));
          setAccountType(resolvedType);
          setFullName((user.user_metadata?.full_name as string) || '');
          setUsername((user.user_metadata?.username as string) || emailFallbackSlug);
          setStudioName((user.user_metadata?.studio_name as string) || '');
          setPhone((user.user_metadata?.phone as string) || '');
        }
      } else {
        // Demo fallback
        setAccountType('freelancer');
        setStudioName('MIRMIA STUDIO & ACADEMY');
        setUsername('johnnylongho');
        setFullName('Johnny Long Hồ');
        setPhone('0901234567');
        setAvatarUrl('/mirmia-logo.png');
        setBankName('MB Bank');
        setBankAccountNumber('0901234567');
        setBankAccountName('JOHNNY LONG HO');
      }
    } catch (err: any) {
      console.error('Lỗi ngoại lệ:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setIsLoading(true);
    fetchUserProfile();
  }, [user]);

  // 2. Tìm kiếm Studio (Autocomplete)
  const handleSearchStudios = async (query: string) => {
    setStudioSearchQuery(query);
    if (!query.trim()) {
      setStudioSearchResults([]);
      return;
    }

    setIsSearchingStudios(true);
    try {
      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('studios')
          .select('*')
          .ilike('name', `%${query.trim()}%`)
          .limit(6);

        if (!error && data) {
          setStudioSearchResults(data);
        }
      } else {
        setStudioSearchResults([
          {
            id: 'mock-s1',
            name: 'MIRMIA STUDIO & ACADEMY',
            logo_url: '/mirmia-logo.png',
            verified_status: true,
            owner_id: 'mock-owner',
          },
          {
            id: 'mock-s2',
            name: 'The Muse Wedding & Concept',
            logo_url: null,
            verified_status: false,
            owner_id: 'mock-owner-2',
          },
          {
            id: 'mock-s3',
            name: 'Lumière Art Studio',
            logo_url: null,
            verified_status: true,
            owner_id: 'mock-owner-3',
          },
        ]);
      }
    } catch (err) {
      console.error('Lỗi tìm kiếm Studio:', err);
    } finally {
      setIsSearchingStudios(false);
    }
  };

  // 3. Gửi yêu cầu gia nhập Studio (status = 'pending')
  const handleSendJoinRequest = async () => {
    if (!user || !selectedStudioToJoin) return;
    setIsJoiningStudio(true);

    try {
      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('studio_members')
          .insert({
            studio_id: selectedStudioToJoin.id,
            user_id: user.id,
            role: 'photographer',
            status: 'pending',
          })
          .select(`
            id,
            studio_id,
            user_id,
            role,
            status,
            created_at,
            studios:studio_id (
              id,
              name,
              logo_url,
              verified_status
            )
          `)
          .single();

        if (error) throw error;

        // Cập nhật account_type của user thành studio_member
        await supabase
          .from('users')
          .update({ account_type: 'studio_member' })
          .eq('id', user.id);

        setCurrentMembership({
          id: data.id,
          studio_id: data.studio_id,
          user_id: data.user_id,
          role: data.role,
          status: data.status,
          created_at: data.created_at,
          studio: (data as any).studios,
        });

        setSelectedStudioToJoin(null);
        setStudioSearchQuery('');
        setToast({
          type: 'success',
          message: `🎉 Đã gửi yêu cầu gia nhập "${selectedStudioToJoin.name}". Vui lòng chờ Studio phê duyệt!`,
        });
      } else {
        await new Promise(r => setTimeout(r, 400));
        setCurrentMembership({
          id: 'mock-pending-id',
          studio_id: selectedStudioToJoin.id,
          user_id: user.id,
          role: 'photographer',
          status: 'pending',
          studio: selectedStudioToJoin,
        });
        setSelectedStudioToJoin(null);
        setToast({
          type: 'success',
          message: `🎉 [Demo] Đã gửi yêu cầu gia nhập Studio thành công!`,
        });
      }
    } catch (err: any) {
      console.error('Lỗi gửi yêu cầu gia nhập:', err);
      setToast({
        type: 'error',
        message: 'Lỗi gửi yêu cầu: ' + (err.message || 'Không thể gửi yêu cầu'),
      });
    } finally {
      setIsJoiningStudio(false);
    }
  };

  // 3b. Gửi yêu cầu gia nhập Studio bằng Mã Lời Mời / Mã Studio (Dành cho Freelancer)
  const handleJoinStudioByCode = async () => {
    if (!studioSearchQuery.trim()) {
      setToast({
        type: 'error',
        message: 'Vui lòng nhập mã lời mời hoặc mã định danh Studio.',
      });
      return;
    }

    setIsJoiningStudio(true);
    const cleanCode = studioSearchQuery.trim();
    const cleanCodeUpper = cleanCode.toUpperCase();

    try {
      if (isSupabaseConfigured && user) {
        // Tìm studio theo invite_code (không phân biệt hoa thường), slug hoặc id (có fallback nếu DB chưa có cột invite_code)
        let targetStudio: any = null;
        const { data: foundStudios, error } = await supabase
          .from('studios')
          .select('*')
          .or(`invite_code.eq.${cleanCodeUpper},invite_code.eq.${cleanCode},slug.eq.${cleanCode}`)
          .limit(1);

        if (error) {
          // Fallback nếu bảng studios chưa chạy SQL thêm cột invite_code / slug
          if (error.message?.includes('does not exist') || error.message?.includes('schema cache')) {
            const { data: fallbackByName, error: fallbackErr } = await supabase
              .from('studios')
              .select('*')
              .ilike('name', `%${cleanCode}%`)
              .limit(1);
            if (fallbackErr) throw fallbackErr;
            targetStudio = fallbackByName && fallbackByName.length > 0 ? fallbackByName[0] : null;
          } else {
            throw error;
          }
        } else {
          targetStudio = foundStudios && foundStudios.length > 0 ? foundStudios[0] : null;
        }

        if (!targetStudio && cleanCode.length === 36) {
          const { data: byId } = await supabase
            .from('studios')
            .select('*')
            .eq('id', cleanCode)
            .maybeSingle();
          targetStudio = byId;
        }

        if (!targetStudio) {
          setToast({
            type: 'error',
            message: `Không tìm thấy Studio với mã "${cleanCode}". Vui lòng kiểm tra lại với Chủ Studio!`,
          });
          setIsJoiningStudio(false);
          return;
        }

        // Gửi yêu cầu gia nhập
        const { data: memberRecord, error: insertError } = await supabase
          .from('studio_members')
          .insert({
            studio_id: targetStudio.id,
            user_id: user.id,
            role: 'photographer',
            status: 'pending',
          })
          .select(`
            id,
            studio_id,
            user_id,
            role,
            status,
            created_at,
            studios:studio_id (
              id,
              name,
              logo_url,
              verified_status
            )
          `)
          .single();

        if (insertError) throw insertError;

        setCurrentMembership({
          id: memberRecord.id,
          studio_id: memberRecord.studio_id,
          user_id: memberRecord.user_id,
          role: memberRecord.role,
          status: memberRecord.status,
          created_at: memberRecord.created_at,
          studio: (memberRecord as any).studios,
        });

        setStudioSearchQuery('');
        setToast({
          type: 'success',
          message: `🎉 Đã gửi yêu cầu gia nhập Studio "${targetStudio.name}". Vui lòng chờ Chủ Studio phê duyệt trong trang Quản lý Nhân sự!`,
        });
      } else {
        await new Promise(r => setTimeout(r, 400));
        setCurrentMembership({
          id: 'mock-pending-' + Date.now(),
          studio_id: 'studio-demo-1',
          user_id: user?.id || 'demo-user',
          role: 'photographer',
          status: 'pending',
          studio: {
            id: 'studio-demo-1',
            name: cleanCode.toUpperCase(),
            verified_status: 'verified',
          } as any,
        });
        setStudioSearchQuery('');
        setToast({
          type: 'success',
          message: `🎉 [Demo] Đã gửi yêu cầu gia nhập Studio "${cleanCode}". Vui lòng chờ Chủ Studio phê duyệt!`,
        });
      }
    } catch (err: any) {
      console.error('Lỗi khi gửi yêu cầu gia nhập Studio:', err);
      setToast({
        type: 'error',
        message: 'Lỗi gửi yêu cầu: ' + (err.message || 'Không thể kết nối'),
      });
    } finally {
      setIsJoiningStudio(false);
    }
  };

  // 4. Hủy yêu cầu gia nhập Studio
  const handleCancelJoinRequest = async () => {
    if (!currentMembership) return;
    if (!window.confirm('Bạn có chắc muốn hủy yêu cầu gia nhập Studio này?')) return;

    try {
      if (isSupabaseConfigured) {
        const { error } = await supabase
          .from('studio_members')
          .delete()
          .eq('id', currentMembership.id);

        if (error) throw error;
      }
      setCurrentMembership(null);
      setToast({
        type: 'info',
        message: 'Đã hủy yêu cầu gia nhập Studio.',
      });
    } catch (err: any) {
      console.error('Lỗi khi hủy yêu cầu:', err);
      setToast({
        type: 'error',
        message: 'Lỗi khi hủy: ' + err.message,
      });
    }
  };

  // 5. Rời khỏi Studio (quay về Freelancer)
  const handleLeaveStudio = async () => {
    if (!currentMembership) return;
    if (!window.confirm(`Bạn có chắc muốn rời khỏi Studio "${currentMembership.studio?.name || 'này'}" và chuyển về chế độ Freelancer?`)) {
      return;
    }

    try {
      if (isSupabaseConfigured) {
        await supabase
          .from('studio_members')
          .delete()
          .eq('id', currentMembership.id);

        await supabase
          .from('users')
          .update({ account_type: 'freelancer' })
          .eq('id', user?.id);
      }
      setCurrentMembership(null);
      setAccountType('freelancer');
      setToast({
        type: 'success',
        message: 'Đã chuyển tài khoản về chế độ Freelancer độc lập.',
      });
    } catch (err: any) {
      console.error('Lỗi rời Studio:', err);
    }
  };

  // 6. Xử lý upload Avatar lên Supabase Storage bucket 'avatars' (tối đa 2MB)
  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size: tối đa 2MB (2 * 1024 * 1024 bytes)
    if (file.size > 2 * 1024 * 1024) {
      setToast({
        type: 'error',
        message: 'Kích thước ảnh đại diện tối đa là 2MB. Vui lòng chọn ảnh nhẹ hơn!',
      });
      if (e.target) e.target.value = '';
      return;
    }

    if (!file.type.startsWith('image/')) {
      setToast({
        type: 'error',
        message: 'Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WEBP).',
      });
      if (e.target) e.target.value = '';
      return;
    }

    setIsUploadingAvatar(true);
    setToast(null);

    try {
      if (isSupabaseConfigured && user) {
        const fileExt = file.name.split('.').pop() || 'jpg';
        const fileName = `${user.id}_${Date.now()}.${fileExt}`;
        const filePath = `${user.id}/${fileName}`;

        // 1. Upload to Supabase Storage 'avatars' bucket
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: true,
          });

        if (uploadError) {
          throw uploadError;
        }

        // 2. Lấy Public URL
        const { data: publicUrlData } = supabase.storage
          .from('avatars')
          .getPublicUrl(filePath);

        const newAvatarUrl = publicUrlData?.publicUrl;
        if (!newAvatarUrl) {
          throw new Error('Không thể lấy đường dẫn ảnh công khai từ Supabase Storage.');
        }

        // 3. Cập nhật ngay vào database
        const { error: dbError } = await supabase
          .from('users')
          .update({
            avatar_url: newAvatarUrl,
            updated_at: new Date().toISOString(),
          })
          .eq('id', user.id);

        if (dbError) {
          throw dbError;
        }

        setAvatarUrl(newAvatarUrl);
        setToast({
          type: 'success',
          message: '🎉 Cập nhật ảnh đại diện thành công!',
        });
      } else {
        // Fallback preview khi offline hoặc mock demo
        const reader = new FileReader();
        reader.onload = ev => {
          if (ev.target?.result) {
            setAvatarUrl(ev.target.result as string);
            setToast({
              type: 'success',
              message: '🎉 [Demo] Đã cập nhật ảnh đại diện thành công!',
            });
          }
        };
        reader.readAsDataURL(file);
      }
    } catch (err: any) {
      console.error('Lỗi khi upload avatar:', err);
      setToast({
        type: 'error',
        message: `Lỗi tải ảnh đại diện: ${err.message || 'Vui lòng thử lại.'}`,
      });
    } finally {
      setIsUploadingAvatar(false);
      if (e.target) e.target.value = '';
    }
  };

  // 7. Hàm lưu toàn bộ cài đặt profile vào bảng users
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      setToast({ type: 'error', message: 'Bạn chưa đăng nhập.' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();

    // Validate Username format
    if (!cleanUsername) {
      setToast({ type: 'error', message: 'Username không được để trống.' });
      return;
    }

    const usernameRegex = /^[a-z0-9_-]+$/;
    if (!usernameRegex.test(cleanUsername)) {
      setToast({
        type: 'error',
        message: 'Username chỉ được chứa chữ thường không dấu, số, gạch ngang (-) hoặc gạch dưới (_).',
      });
      return;
    }

    setIsSaving(true);
    setToast(null);

    try {
      if (isSupabaseConfigured) {
        // Kiểm tra xem username có bị trùng với thợ ảnh khác không
        const { data: existingUser } = await supabase
          .from('users')
          .select('id')
          .eq('username', cleanUsername)
          .neq('id', user.id)
          .maybeSingle();

        if (existingUser) {
          setToast({
            type: 'error',
            message: `Username "${cleanUsername}" đã có người sử dụng. Vui lòng chọn username khác.`,
          });
          setIsSaving(false);
          return;
        }

        const mappedAccountType = userRole === 'manager' ? 'studio_admin' : userRole === 'member' ? 'studio_member' : 'freelancer';
        // Thực hiện upsert bảng users (tự động tạo dòng mới nếu tài khoản mới chưa có trong public.users)
        let updatePayload: any = {
          id: user.id,
          email: user.email || null,
          role: userRole,
          account_type: mappedAccountType,
          studio_name: studioName.trim() || null,
          avatar_url: avatarUrl.trim() || null,
          facebook_url: facebookUrl.trim() || null,
          username: cleanUsername,
          full_name: fullName.trim(),
          phone: phone.trim(),
          bank_name: bankName.trim(),
          bank_account_number: bankAccountNumber.trim(),
          bank_account_name: bankAccountName.trim().toUpperCase(),
          updated_at: new Date().toISOString(),
        };

        let { data: savedRows, error: updateError } = await supabase
          .from('users')
          .upsert(updatePayload, { onConflict: 'id' })
          .select();

        // Fallback tự động nếu Supabase bị Schema Cache thiếu cột facebook_url hoặc account_type
        if (
          updateError &&
          (updateError.message?.toLowerCase().includes('facebook_url') ||
            updateError.details?.toLowerCase().includes('facebook_url') ||
            updateError.message?.toLowerCase().includes('account_type'))
        ) {
          console.warn('[Supabase Schema Cache] Tự động fallback lưu bỏ qua cột chưa có trong schema cache.');
          if (updateError.message?.toLowerCase().includes('facebook_url') || updateError.details?.toLowerCase().includes('facebook_url')) {
            delete updatePayload.facebook_url;
            localStorage.setItem(`lensy_fb_${user.id}`, facebookUrl.trim());
          }
          if (updateError.message?.toLowerCase().includes('account_type')) {
            delete updatePayload.account_type;
          }
          const retryRes = await supabase
            .from('users')
            .upsert(updatePayload, { onConflict: 'id' })
            .select();
          savedRows = retryRes.data;
          updateError = retryRes.error;
        }

        if (updateError) {
          throw updateError;
        }

        if (!savedRows || savedRows.length === 0) {
          throw new Error('Không thể ghi nhận dữ liệu vào hồ sơ người dùng (RLS hoặc quyền truy cập).');
        }

        // Đồng bộ lại metadata của Supabase Auth để giao diện (Sidebar, Header) cập nhật ngay lập tức
        try {
          await supabase.auth.updateUser({
            data: {
              full_name: fullName.trim(),
              username: cleanUsername,
              studio_name: studioName.trim() || undefined,
              phone: phone.trim() || undefined,
              avatar_url: avatarUrl.trim() || null,
            },
          });
        } catch (authMetaErr) {
          console.warn('Không thể đồng bộ auth user_metadata:', authMetaErr);
        }

        // Cập nhật bổ sung vào studio_members nếu đã gia nhập studio
        try {
          await supabase
            .from('studio_members')
            .update({
              facebook_url: facebookUrl.trim() || null,
              updated_at: new Date().toISOString(),
            })
            .eq('user_id', user.id);
        } catch (memberErr) {
          console.warn('Bỏ qua lỗi cập nhật facebook_url trên studio_members:', memberErr);
        }

        if (switchAccountType) switchAccountType(userRole);
        if (refreshGlobalWorkspace) refreshGlobalWorkspace();

        setToast({
          type: 'success',
          message: '🎉 Đã lưu cài đặt thông tin Profile & Tài khoản ngân hàng thành công!',
        });
      } else {
        await new Promise(res => setTimeout(res, 600));
        setToast({
          type: 'success',
          message: '🎉 [Demo] Đã lưu thông tin cài đặt thành công!',
        });
      }
    } catch (err: any) {
      console.error('Lỗi lưu cài đặt:', err);
      setToast({
        type: 'error',
        message: `Lỗi khi lưu: ${err.message || 'Vui lòng kiểm tra lại kết nối.'}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // 3. SỬA LỖI ĐƯỜNG DẪN LOCALHOST Ở MỤC SAO CHÉP LINK:
  // Lấy host động qua window.location.origin hoặc fallback biến môi trường (tự động đúng ở cả dev và Vercel)
  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : (import.meta.env.VITE_APP_URL || 'http://localhost:5173');
  const emailFallbackSlug = (user?.email ? user.email.split('@')[0] : 'user')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  const activeUsername = username || (user as any)?.username || user?.user_metadata?.username || emailFallbackSlug;
  const bookingUrl = `${currentOrigin}/book/${activeUsername}`;

  const handleCopyBookingLink = async () => {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      setIsCopiedLink(true);
      setToast({
        type: 'success',
        message: `📋 Đã copy link đặt lịch (${bookingUrl}) vào Clipboard!`,
      });
      setTimeout(() => setIsCopiedLink(false), 2500);
    } catch (err) {
      console.error('Không thể copy link:', err);
    }
  };

  if (isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.2 }}
        className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-slate-100"
      >
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mb-4 animate-pulse">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
        <p className="text-sm font-semibold text-slate-300">Đang tải thông tin cài đặt...</p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
      className="w-full h-full flex flex-col gap-6"
    >
      {/* Toast Notification */}
      {toast && (
        <ToastPopup
          type={toast.type}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Top Header & Action Link (Single row aligned, no duplicate h1 or back btn) */}
      <div className="w-full max-w-4xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Phân loại tài khoản Freelancer / Studio, thương hiệu và nhận cọc VietQR.
        </p>

        <Link
          to={`/book/${username || (user?.email ? user.email.split('@')[0].toLowerCase().replace(/[^a-z0-9-]/g, '') : 'user')}`}
          target="_blank"
          rel="noreferrer"
          className="px-3.5 py-2 rounded-xl bg-white/60 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 backdrop-blur-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
          <span>Xem Trang Đặt Lịch Của Tôi</span>
        </Link>
      </div>

      {/* Dynamic Booking Link Preview Card */}
      <div className="w-full max-w-4xl p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400 font-bold text-xs">
            <Sparkles className="w-4 h-4" />
            <span>Đường Dẫn Đặt Lịch Độc Quyền Dành Cho Khách Hàng (Dynamic Routing)</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30">
            /book/:username
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
          Gửi đường link này cho khách hàng tiềm năng qua tin nhắn, Zalo hoặc gắn lên Bio Facebook / Instagram để khách tự chọn lịch và đặt cọc giữ chỗ:
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <div className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-zinc-800 font-mono text-xs text-orange-600 dark:text-orange-400 select-all truncate flex items-center gap-2">
            <AtSign className="w-4 h-4 text-slate-400 dark:text-zinc-500 flex-shrink-0" />
            <span className="truncate">{bookingUrl}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyBookingLink}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer ${
              isCopiedLink
                ? 'bg-emerald-600 text-white'
                : 'bg-orange-600 hover:bg-orange-500 text-white'
            }`}
          >
            {isCopiedLink ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{isCopiedLink ? 'Đã Copy!' : 'Sao Chép Link'}</span>
          </button>
        </div>
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSaveSettings} className="w-full max-w-4xl space-y-6">
        {/* ==================================================================== */}
        {/* SECTION 1: PHÂN LOẠI TÀI KHOẢN (FREELANCER VS STUDIO MEMBER)         */}
        {/* ==================================================================== */}
        <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200/60 dark:border-white/10">
            <User className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                1. Phân Loại Tài Khoản (Account Type)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-white/50">
                Chọn mô hình hoạt động để hệ thống áp dụng nhận diện thương hiệu chuẩn xác
              </p>
            </div>
          </div>

          {/* THẺ BADGE TĨNH HIỂN THỊ VAI TRÒ HIỆN TẠI (Chuẩn SaaS B2B - Loại bỏ hoàn toàn Radio buttons) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-slate-100/80 dark:bg-black/30 border border-slate-200 dark:border-white/10">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-sm ${
                  accountType === 'studio_admin'
                    ? 'bg-orange-500/10 text-orange-500 border border-orange-500/30'
                    : accountType === 'studio_member'
                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-500 border border-amber-500/30'
                }`}
              >
                {accountType === 'studio_admin' ? (
                  <Crown className="w-6 h-6" />
                ) : accountType === 'studio_member' ? (
                  <Building2 className="w-6 h-6" />
                ) : (
                  <User className="w-6 h-6" />
                )}
              </div>
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                  Vai trò tài khoản hiện tại
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {accountType === 'studio_admin'
                      ? 'Chủ Studio / Quản Lý (Studio Admin)'
                      : accountType === 'studio_member'
                      ? 'Thành Viên Studio (Ekip / Studio Member)'
                      : 'Freelancer (Thợ ảnh tự do)'}
                  </span>
                  <span
                    className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${
                      accountType === 'studio_admin'
                        ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30'
                        : accountType === 'studio_member'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                    }`}
                  >
                    Đang Hoạt Động
                  </span>
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-zinc-400 sm:text-right">
              {accountType === 'studio_admin' ? (
                <span className="inline-flex items-center gap-1.5 text-orange-600 dark:text-orange-400 font-medium">
                  <Sparkles className="w-4 h-4" /> Không gian Studio mở rộng
                </span>
              ) : accountType === 'studio_member' ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                  <Sparkles className="w-4 h-4" /> Không gian Hybrid (Job Studio & Job Riêng)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                  <ShieldCheck className="w-4 h-4" /> Không gian vận hành Solo độc lập
                </span>
              )}
            </div>
          </div>

          {/* ==================================================================== */}
          {/* 2 KHỐI CHỨC NĂNG DÀNH CHO FREELANCER (NÂNG CẤP STUDIO & GIA NHẬP)     */}
          {/* ==================================================================== */}
          {accountType === 'freelancer' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Khối 1 (Up-sell): Nâng Cấp Lên Chủ Studio */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-orange-500/10 via-amber-500/5 to-transparent border border-orange-500/30 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400 font-bold text-xs uppercase tracking-wider">
                    <Zap className="w-4 h-4" />
                    <span>Nâng Cấp Lên Chủ Studio (SaaS Pro)</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Mở rộng quy mô, quản trị ekip & thiết bị
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Nâng cấp tài khoản để tạo Studio riêng, phân công thợ, tính bảng lương ekip tự động và tạo bảng giá không giới hạn.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/dashboard/packages')}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-xs shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Crown className="w-4 h-4" />
                  <span>Nâng Cấp Lên Chủ Studio</span>
                </button>
              </div>

              {/* Khối 2 (Join Studio): Nhập Mã Lời Mời / Mã Studio */}
              <div className="p-5 rounded-2xl bg-slate-100/80 dark:bg-black/30 border border-slate-200 dark:border-white/10 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs uppercase tracking-wider">
                    <Building2 className="w-4 h-4" />
                    <span>Gia Nhập Studio (Studio Member)</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Nhập mã lời mời hoặc mã định danh Studio
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Nhập mã do Chủ Studio cung cấp để gửi yêu cầu gia nhập ekip. Bạn vẫn giữ quyền quản lý lịch chụp riêng (Hybrid Workspace).
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={studioSearchQuery}
                      onChange={e => setStudioSearchQuery(e.target.value)}
                      placeholder="Nhập mã Studio (VD: MIRMIA-VIP88)"
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 outline-none focus:border-blue-400"
                    />
                    <button
                      type="button"
                      onClick={handleJoinStudioByCode}
                      disabled={isJoiningStudio || !studioSearchQuery.trim()}
                      className="py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md shadow-blue-600/20 cursor-pointer flex-shrink-0"
                    >
                      {isJoiningStudio ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span>Gửi Yêu Cầu</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Trạng thái yêu cầu gia nhập đang chờ duyệt nếu có */}
          {currentMembership && currentMembership.status === 'pending' && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 animate-fadeIn">
              <div className="flex items-center gap-3">
                <Clock className="w-5 h-5 text-amber-500 flex-shrink-0" />
                <div className="text-xs">
                  <p className="font-bold text-amber-700 dark:text-amber-300">
                    Yêu cầu gia nhập Studio đang chờ phê duyệt
                  </p>
                  <p className="text-slate-600 dark:text-zinc-400">
                    Bạn đã gửi yêu cầu gia nhập <strong>{currentMembership.studio?.name || 'Studio'}</strong>. Khi Chủ Studio duyệt, vai trò của bạn sẽ tự động chuyển sang Studio Member.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelJoinRequest}
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline flex-shrink-0 font-medium"
              >
                Hủy yêu cầu
              </button>
            </div>
          )}

          {/* KỊCH BẢN QUẢN LÝ STUDIO: Hiển thị Tên Studio & Mã Mời Nhân Sự */}
          {userRole === 'manager' && (
            <div className="p-4 rounded-2xl bg-orange-500/5 border border-orange-500/20 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[#df8653]">
                  <Crown className="w-4 h-4" />
                  <span>Thông Tin Studio & Mã Mời Ekip</span>
                </div>
                <Link
                  to="/dashboard/studio-settings"
                  className="text-[11px] font-bold text-orange-600 dark:text-orange-400 hover:underline flex items-center gap-1"
                >
                  <span>Mở trang Quản trị Studio</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Tên Studio Quản Lý *
                  </label>
                  <input
                    type="text"
                    required
                    value={studioName}
                    onChange={e => setStudioName(e.target.value)}
                    placeholder="VD: MIRMIA STUDIO & ACADEMY"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white outline-none focus:border-orange-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Mã Mời Ekip (Invite Code)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={currentStudio?.invite_code || 'MIRMIA-VIP88'}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-orange-600 dark:text-orange-400 select-all"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(currentStudio?.invite_code || 'MIRMIA-VIP88');
                        setToast({ type: 'success', message: '📋 Đã copy mã mời Studio vào Clipboard!' });
                      }}
                      className="px-3.5 py-2.5 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 text-[#df8653] text-xs font-bold transition-all cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================================================================== */}
          {/* KỊCH BẢN 1: FREELANCER (Upload logo cá nhân & Thương hiệu riêng)    */}
          {/* ==================================================================== */}
          {accountType === 'freelancer' && (
            <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20 space-y-4 animate-fadeIn">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-500">
                <Sparkles className="w-4 h-4" />
                <span>Thiết Lập Thương Hiệu Cá Nhân Freelancer</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Tên Thương Hiệu Cá Nhân *
                  </label>
                  <input
                    type="text"
                    required
                    value={studioName}
                    onChange={e => setStudioName(e.target.value)}
                    placeholder="VD: Long Ho Wedding Photography"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-amber-500" />
                    <span>URL Logo / Ảnh Đại Diện Cá Nhân</span>
                  </label>
                  <input
                    type="url"
                    value={avatarUrl}
                    onChange={e => setAvatarUrl(e.target.value)}
                    placeholder="https://example.com/my-logo.png"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white outline-none focus:border-amber-400 font-mono"
                  />
                </div>
              </div>

              {/* Logo Preview */}
              {avatarUrl && (
                <div className="flex items-center gap-3 pt-1">
                  <div className="w-12 h-12 rounded-xl overflow-hidden border border-amber-500/40 bg-slate-950 p-1 flex-shrink-0">
                    <img
                      src={avatarUrl}
                      alt="Logo cá nhân"
                      className="w-full h-full object-cover rounded-lg"
                      onError={e => {
                        (e.target as HTMLImageElement).src = '/mirmia-logo.png';
                      }}
                    />
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Logo cá nhân sẽ xuất hiện tại góc trên trang đặt lịch riêng của bạn.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ==================================================================== */}
          {/* KỊCH BẢN 2: GIA NHẬP / THUỘC MỘT STUDIO (Tìm bằng Mã mời & Bắt Tay Kép) */}
          {/* ==================================================================== */}
          {(accountType === 'studio_member' || accountType === 'freelancer') && (
            <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-400">
                  <Building2 className="w-4 h-4" />
                  <span>Trạng Thái Gia Nhập Studio (Bắt Tay Kép)</span>
                </div>
              </div>

              {/* Trường hợp A: Đang chờ duyệt (status = 'pending') */}
              {currentMembership && currentMembership.status === 'pending' && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-amber-400 font-bold text-xs sm:text-sm">
                      <Clock className="w-4 h-4 animate-spin" />
                      <span>Đang chờ Studio "{currentMembership.studio?.name || 'Studio'}" phê duyệt... (Pending)</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelJoinRequest}
                      className="text-xs text-rose-400 hover:text-rose-300 underline font-semibold"
                    >
                      Hủy yêu cầu
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-black/30 border border-amber-200/80 dark:border-white/5 text-[11px] text-amber-900 dark:text-slate-300 leading-relaxed">
                    ⚠️ <strong>Lưu ý quan trọng:</strong> Trong lúc yêu cầu đang ở trạng thái <em>Pending</em>, profile công khai (<code className="text-orange-600 dark:text-amber-400 font-semibold">/book/{activeUsername}</code>) của bạn vẫn duy trì tên và logo cá nhân, <strong>chưa được phép hiển thị</strong> logo hoặc tên của Studio đó cho đến khi Admin phê duyệt.
                  </div>
                </div>
              )}

              {/* Trường hợp B: Đã được duyệt chính thức (status = 'approved') */}
              {currentMembership && currentMembership.status === 'approved' && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl overflow-hidden border border-emerald-500/40 bg-slate-950 p-1 flex-shrink-0">
                      <img
                        src={currentMembership.studio?.logo_url || '/mirmia-logo.png'}
                        alt="Studio Logo"
                        className="w-full h-full object-cover rounded-lg"
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {currentMembership.studio?.name || 'Studio Đã Xác Thực'}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold border border-emerald-500/30">
                          <ShieldCheck className="w-3 h-3 text-emerald-400" />
                          <span>Đã Xác Thực</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Vai trò: {currentMembership.role === 'admin' ? 'Quản trị viên Studio' : 'Thợ chụp trực thuộc'} • Trang đặt lịch của bạn hiện hiển thị thương hiệu Studio.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleLeaveStudio}
                    className="self-end sm:self-center px-3 py-1.5 rounded-xl border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-400 text-xs font-bold transition-colors flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Rời Studio</span>
                  </button>
                </div>
              )}

              {/* Trường hợp C: Bị từ chối (status = 'rejected') */}
              {currentMembership && currentMembership.status === 'rejected' && (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-rose-300 text-xs font-medium">
                    <XCircle className="w-4 h-4 text-rose-400" />
                    <span>Yêu cầu gia nhập Studio đã bị từ chối.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelJoinRequest}
                    className="text-xs text-amber-400 underline font-bold"
                  >
                    Chọn Studio khác
                  </button>
                </div>
              )}

              {/* Trường hợp D: Chưa có membership -> Cho phép Tìm kiếm & Gửi Request */}
              {!currentMembership && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-blue-400" />
                      <span>Tìm Kiếm Studio Đã Đăng Ký Trên Lensy *</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={studioSearchQuery}
                        onChange={e => handleSearchStudios(e.target.value)}
                        placeholder="Nhập tên Studio để tìm kiếm (VD: MIRMIA...)"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-400"
                      />
                      {isSearchingStudios && (
                        <div className="absolute right-3 top-2.5">
                          <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dropdown Kết Quả Tìm Kiếm */}
                  {studioSearchResults.length > 0 && !selectedStudioToJoin && (
                    <div className="p-2 rounded-2xl bg-slate-900/95 border border-slate-700/80 shadow-2xl space-y-1 max-h-48 overflow-y-auto">
                      {studioSearchResults.map(s => (
                        <div
                          key={s.id}
                          onClick={() => {
                            setSelectedStudioToJoin(s);
                            setStudioSearchQuery(s.name);
                            setStudioSearchResults([]);
                          }}
                          className="p-2.5 rounded-xl hover:bg-white/10 cursor-pointer flex items-center justify-between transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-800 border border-white/10 flex-shrink-0">
                              <img
                                src={s.logo_url || '/mirmia-logo.png'}
                                alt={s.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <span className="text-xs font-bold text-white">{s.name}</span>
                          </div>
                          {s.verified_status && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
                              Verified
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Studio Đã Chọn Để Gửi Request */}
                  {selectedStudioToJoin && (
                    <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-800 border border-blue-500/30 flex-shrink-0">
                          <img
                            src={selectedStudioToJoin.logo_url || '/mirmia-logo.png'}
                            alt={selectedStudioToJoin.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white">{selectedStudioToJoin.name}</p>
                          <p className="text-[10px] text-slate-400">Đã chọn Studio này</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedStudioToJoin(null)}
                          className="text-xs text-slate-400 hover:text-white px-2 py-1"
                        >
                          Đổi
                        </button>
                        <button
                          type="button"
                          disabled={isJoiningStudio}
                          onClick={handleSendJoinRequest}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-blue-500/20 transition-all"
                        >
                          {isJoiningStudio ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                          <span>Gửi Yêu Cầu Gia Nhập</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ==================================================================== */}
        {/* SECTION 2: THÔNG TIN CÁ NHÂN & LIÊN HỆ                             */}
        {/* ==================================================================== */}
        <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200/60 dark:border-white/10">
            <Building2 className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                2. Thông Tin Định Danh & Liên Hệ
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-white/50">
                Hiển thị trên Thư báo giá, Form đặt lịch và Hợp đồng điện tử
              </p>
            </div>
          </div>

          {/* AVATAR UPLOAD BLOCK */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 p-4 rounded-2xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/10">
            <div
              onClick={() => !isUploadingAvatar && avatarInputRef.current?.click()}
              className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden shadow-lg border-2 border-amber-400/50 group cursor-pointer shrink-0"
              title="Nhấn để đổi ảnh đại diện"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName || 'Avatar'}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-tr from-amber-500 to-orange-400 flex items-center justify-center text-white text-2xl font-bold">
                  {(fullName || 'L').charAt(0).toUpperCase()}
                </div>
              )}

              {/* Hover Dark Overlay with Camera Icon */}
              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center text-white text-center p-1">
                <Camera className="w-6 h-6 text-white mb-1 drop-shadow" />
                <span className="text-[10px] font-semibold tracking-wide">Đổi Ảnh</span>
              </div>

              {/* Uploading Spinner Overlay */}
              {isUploadingAvatar && (
                <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center text-white z-20">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400 mb-1" />
                  <span className="text-[10px] font-medium text-amber-300">Đang tải...</span>
                </div>
              )}
            </div>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarFileSelected}
              className="hidden"
            />

            <div className="flex-1 text-center sm:text-left space-y-2">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                  Ảnh Đại Diện Hồ Sơ
                </h3>
                {isVerified ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                    <BadgeCheck className="w-3.5 h-3.5 text-blue-500" />
                    Đã xác thực thợ ảnh
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-200/60 dark:bg-white/10 text-slate-600 dark:text-slate-400">
                    Chưa xác thực
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                Ảnh đại diện xuất hiện trong danh sách ekip, thư báo giá gửi khách và lịch chụp Kanban. Dung lượng file tối đa <strong>2MB</strong> (định dạng JPG, PNG, WEBP).
              </p>
              <button
                type="button"
                disabled={isUploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-200/80 hover:bg-slate-300/80 dark:bg-white/10 dark:hover:bg-white/20 text-slate-800 dark:text-white transition-all"
              >
                <Camera className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Tải ảnh từ máy tính</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Họ và tên thợ ảnh */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Họ Và Tên Thợ Ảnh / Quản Lý *</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Minh Anh"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none font-medium"
              />
            </div>

            {/* Username */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <AtSign className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Username Định Tuyến (/book/:username) *</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                  placeholder="VD: minhanh-photo"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs font-mono text-amber-600 dark:text-amber-300 placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none"
                />
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                Chỉ gồm chữ thường, số, dấu gạch nối (ví dụ: <code className="text-amber-500 dark:text-amber-400/80">minhanh-photo</code>)
              </p>
            </div>

            {/* Số điện thoại / Zalo */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Số Điện Thoại / Hotline Zalo *</span>
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="VD: 09xx xxx xxx"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none font-medium"
              />
            </div>

            {/* Link Facebook Cá Nhân & Trạng Thái Xác Thực */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-blue-500" />
                  <span>Link Facebook Cá Nhân</span>
                </label>
                {/* Trạng thái xác thực */}
                {isVerified ? (
                  <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                    <BadgeCheck className="w-3 h-3 text-blue-500" />
                    Trạng thái: Đã xác thực
                  </span>
                ) : facebookUrl && facebookUrl.trim() ? (
                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                    Trạng thái: Chờ duyệt
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    Trạng thái: Chưa xác thực
                  </span>
                )}
              </div>
              <input
                type="url"
                value={facebookUrl}
                onChange={e => setFacebookUrl(e.target.value)}
                placeholder="https://facebook.com/username-cua-ban"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-blue-400 focus:ring-1 focus:ring-blue-400 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none font-medium"
              />
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                Chủ Studio sẽ kiểm tra trang cá nhân Facebook này để cấp tích xanh xác thực danh tính thợ ảnh.
              </p>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SECTION 3: TÀI KHOẢN NGÂN HÀNG (VIETQR & NHẮC NỢ)                   */}
        {/* ==================================================================== */}
        <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200/60 dark:border-white/10">
            <CreditCard className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                3. Tài Khoản Ngân Hàng Nhận Tiền (VietQR & Trợ Lý Nhắc Nợ)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-white/50">
                Hệ thống sẽ dùng chính xác thông tin này để tạo mã VietQR cọc và tự động điền vào tin nhắn đòi nợ
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Tên Ngân Hàng (Chọn từ danh sách hoặc nhập ngân hàng khác) */}
            <div className="space-y-1.5 sm:col-span-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Tên Ngân Hàng *</span>
              </label>
              <select
                value={POPULAR_BANKS.includes(bankName) ? bankName : '__custom__'}
                onChange={e => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setBankName(POPULAR_BANKS.includes(bankName) ? '' : bankName);
                  } else {
                    setBankName(val);
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs text-slate-900 dark:text-white transition-all outline-none font-medium cursor-pointer"
              >
                {POPULAR_BANKS.map(b => (
                  <option key={b} value={b} className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-white">
                    {b}
                  </option>
                ))}
                <option value="__custom__" className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-white">
                  Ngân hàng khác (Tự nhập)...
                </option>
              </select>
              {!POPULAR_BANKS.includes(bankName) && (
                <input
                  type="text"
                  required
                  value={bankName}
                  onChange={e => setBankName(e.target.value)}
                  placeholder="Nhập tên ngân hàng (VD: Timo, KienlongBank...)"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-amber-400/70 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none font-medium mt-1.5"
                />
              )}
            </div>

            {/* Số Tài Khoản */}
            <div className="space-y-1.5 sm:col-span-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Số Tài Khoản Ngân Hàng *</span>
              </label>
              <input
                type="text"
                required
                value={bankAccountNumber}
                onChange={e => setBankAccountNumber(e.target.value.replace(/\s+/g, ''))}
                placeholder="VD: 09xx xxx xxx"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none"
              />
            </div>

            {/* Tên Chủ Tài Khoản */}
            <div className="space-y-1.5 sm:col-span-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Chủ Tài Khoản (Không Dấu) *</span>
              </label>
              <input
                type="text"
                required
                value={bankAccountName}
                onChange={e => setBankAccountName(e.target.value.toUpperCase())}
                placeholder="VD: NGUYEN MINH ANH"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 text-xs font-mono font-bold text-amber-600 dark:text-amber-300 placeholder-slate-400 dark:placeholder-slate-600 transition-all outline-none uppercase"
              />
            </div>
          </div>

          {/* Minh họa tích hợp thông minh */}
          <div className="p-3.5 rounded-2xl bg-white/40 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300">
            <ShieldCheck className="w-5 h-5 text-emerald-500 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1 text-[11px]">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                Tự động hóa thông tin tài khoản:
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                1. Khi khách quét mã QR cọc tại trang báo giá, hệ thống sẽ tự động tạo QR VietQR với STK: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{bankAccountNumber || '...'}</strong> ({bankName}) - Chủ TK: <strong className="text-amber-600 dark:text-amber-300">{bankAccountName || '...'}</strong>.
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                2. Tính năng <strong className="text-amber-600 dark:text-amber-400">Trợ Lý Nhắc Nợ</strong> tại Dashboard sẽ tự động điền STK này vào mẫu tin nhắn đòi nợ khi bạn bấm Copy sang Zalo.
              </p>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SECTION 4: KẾT NỐI TELEGRAM CÁ NHÂN (CHO FREELANCER & EKIP)         */}
        {/* ==================================================================== */}
        <div className="p-5 sm:p-7 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-white/10">
            <div className="flex items-center gap-2.5">
              <Send className="w-5 h-5 text-sky-500" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  4. Kết Nối Telegram Cá Nhân (Nhận Báo Lịch & Tiền Cọc)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-white/50">
                  Nhận thông báo tức thì về điện thoại khi có khách đặt lịch mới hoặc chuyển khoản cọc VietQR
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={tgEnabled}
                onChange={e => {
                  const enabled = e.target.checked;
                  setTgEnabled(enabled);
                  saveTelegramConfig(
                    { ...getTelegramConfig(null), botToken: tgBotToken.trim(), chatId: tgChatId.trim(), isEnabled: enabled },
                    null
                  );
                }}
                className="w-4 h-4 rounded text-orange-600 focus:ring-orange-500"
              />
              <span className="text-xs font-bold text-slate-700 dark:text-zinc-200">
                {tgEnabled ? 'Đang bật' : 'Tạm tắt'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Telegram Bot Token
              </label>
              <input
                type="text"
                value={tgBotToken}
                onChange={e => {
                  const val = e.target.value;
                  setTgBotToken(val);
                  saveTelegramConfig(
                    { ...getTelegramConfig(null), botToken: val.trim(), chatId: tgChatId.trim(), isEnabled: tgEnabled },
                    null
                  );
                }}
                placeholder="VD: 123456789:ABCdefGHIjklMNOpqrs..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-xs font-mono text-slate-900 dark:text-white outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Chat ID Cá Nhân (hoặc ID Group)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={tgChatId}
                  onChange={e => {
                    const val = e.target.value;
                    setTgChatId(val);
                    saveTelegramConfig(
                      { ...getTelegramConfig(null), botToken: tgBotToken.trim(), chatId: val.trim(), isEnabled: tgEnabled },
                      null
                    );
                  }}
                  placeholder="VD: 987654321"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100/90 dark:bg-black/40 border border-slate-200 dark:border-white/10 focus:border-sky-400 focus:ring-1 focus:ring-sky-400 text-xs font-mono text-slate-900 dark:text-white outline-none"
                />
                <button
                  type="button"
                  disabled={isTestingTg}
                  onClick={async () => {
                    setIsTestingTg(true);
                    saveTelegramConfig(
                      { ...getTelegramConfig(null), botToken: tgBotToken.trim(), chatId: tgChatId.trim(), isEnabled: tgEnabled },
                      null
                    );
                    const res = await testTelegramConnection(tgBotToken, tgChatId, fullName || 'Lensy Freelancer');
                    setIsTestingTg(false);
                    setToast({ type: res.success ? 'success' : 'error', message: res.message });
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-bold shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                >
                  {isTestingTg ? 'Đang test...' : 'Test Bot'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2.5 rounded-xl bg-white/60 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 border border-white/60 dark:border-white/10 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors"
          >
            Hủy Bỏ
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 shadow-xs transition-all cursor-pointer"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang Lưu...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Lưu Cài Đặt Hồ Sơ</span>
              </>
            )}
          </button>
        </div>
      </form>
    </motion.div>
  );
};
