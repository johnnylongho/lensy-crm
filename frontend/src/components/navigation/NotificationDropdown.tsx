import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Clock,
  Calendar,
  AlertTriangle,
  FolderOpen,
  DollarSign,
  Users,
  Check,
  Send,
  ExternalLink,
  Bot,
  Sparkles,
  ChevronRight,
  X,
} from 'lucide-react';
import { CalendarEvent } from '../../types';
import { getTelegramConfig } from '../../lib/telegramNotifier';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

export interface AppNotification {
  id: string;
  type: 'urgent' | 'schedule' | 'finance' | 'system';
  title: string;
  message: string;
  timeAgo: string;
  dateKey?: string;
  bookingId?: string;
  actionUrl?: string;
  isRead: boolean;
}

interface Props {
  events?: CalendarEvent[];
  onOpenBookingDetail?: (bookingId: string) => void;
}

export const NotificationDropdown: React.FC<Props> = ({ events: propEvents, onOpenBookingDetail }) => {
  const navigate = useNavigate();
  const { currentStudio, isStudioAdmin, isFreelancer, userStudios } = useWorkspace();
  const [isOpen, setIsOpen] = useState(false);
  const [pendingJoinCount, setPendingJoinCount] = useState<number>(0);
  const [cachedBookings, setCachedBookings] = useState<CalendarEvent[]>(() => {
    try {
      const cached = localStorage.getItem('lensy_cached_bookings');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [activeFilter, setActiveFilter] = useState<'all' | 'urgent' | 'schedule' | 'finance'>('all');
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('lensy_read_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Quét số lượng yêu cầu gia nhập Studio đang chờ duyệt (dành cho Quản lý Studio)
  useEffect(() => {
    if (!isSupabaseConfigured || !isStudioAdmin || !currentStudio?.id) {
      setPendingJoinCount(0);
      return;
    }

    let cancelled = false;
    const targetIds =
      userStudios && userStudios.length > 0
        ? userStudios.map(s => s.id)
        : [currentStudio.id];

    const fetchPendingCount = async () => {
      try {
        const { count, error } = await supabase
          .from('studio_members')
          .select('id', { count: 'exact', head: true })
          .in('studio_id', targetIds)
          .eq('status', 'pending');

        if (!error && !cancelled) {
          setPendingJoinCount(count || 0);
        }
      } catch {
        // ignore
      }
    };

    fetchPendingCount();
    return () => {
      cancelled = true;
    };
  }, [isStudioAdmin, currentStudio?.id, userStudios, isOpen]);

  // Đóng dropdown khi click ngoài
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Lắng nghe sự kiện cập nhật lịch chụp toàn cục & Supabase Realtime
  useEffect(() => {
    const handleBookingsUpdated = (e: any) => {
      if (Array.isArray(e?.detail)) {
        setCachedBookings(e.detail);
      } else {
        try {
          const cached = localStorage.getItem('lensy_cached_bookings');
          if (cached) setCachedBookings(JSON.parse(cached));
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('lensy:bookings-updated', handleBookingsUpdated);

    let channel: any = null;
    if (isSupabaseConfigured) {
      channel = supabase
        .channel('notification-bell-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bookings' },
          payload => {
            if (payload.eventType === 'INSERT' && payload.new) {
              const b: any = payload.new;
              const mapped: CalendarEvent = {
                id: b.id,
                quoteToken: b.quote_token,
                clientName: b.client_name || 'Khách hàng mới',
                clientPhone: b.client_phone || '',
                sessionType: b.session_type || 'portrait',
                eventDate: b.event_date || new Date().toISOString().split('T')[0],
                startTime: b.start_time ? String(b.start_time).slice(0, 5) : '08:00',
                endTime: b.end_time ? String(b.end_time).slice(0, 5) : '12:00',
                location: b.location || 'Tại Studio',
                status: b.status || 'lead',
                packagePrice: Number(b.package_price || 0),
                depositAmount: Number(b.deposit_amount || 0),
                paidAmount: Number(b.paid_amount || 0),
                remainingAmount: Math.max(0, Number(b.package_price || 0) - Number(b.paid_amount || 0)),
                studio_id: b.studio_id,
                created_at: b.created_at,
                updated_at: b.updated_at,
              };
              setCachedBookings(prev => {
                if (prev.some(x => x.id === mapped.id)) return prev;
                return [mapped, ...prev];
              });
            } else if (payload.eventType === 'UPDATE' && payload.new) {
              const b: any = payload.new;
              setCachedBookings(prev =>
                prev.map(x =>
                  x.id === b.id
                    ? {
                      ...x,
                      status: b.status || x.status,
                      paidAmount: Number(b.paid_amount ?? x.paidAmount),
                      updated_at: b.updated_at || new Date().toISOString(),
                    }
                    : x
                )
              );
            }
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('lensy:bookings-updated', handleBookingsUpdated);
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  // Lấy danh sách booking từ props hoặc state cache đồng bộ
  const bookings: CalendarEvent[] = useMemo(() => {
    if (propEvents && propEvents.length > 0) return propEvents;
    return cachedBookings;
  }, [propEvents, cachedBookings]);

  // Quét và sinh danh sách thông báo thông minh từ tình trạng Studio thực tế
  const notifications: AppNotification[] = useMemo(() => {
    const list: AppNotification[] = [];
    const today = new Date();
    const todayStr = today.toISOString().substring(0, 10);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().substring(0, 10);

    // 0. Yêu cầu gia nhập Studio đang chờ duyệt
    if (isStudioAdmin && pendingJoinCount > 0) {
      const id = `pending-studio-join-${pendingJoinCount}`;
      list.push({
        id,
        type: 'urgent',
        title: `Có ${pendingJoinCount} yêu cầu gia nhập Studio chờ duyệt`,
        message: 'Mở Quản Trị Studio → Quản Lý Nhân Sự để phê duyệt thành viên mới vào ekip.',
        timeAgo: 'Nhân sự mới',
        actionUrl: '/dashboard/studio-settings',
        isRead: readIds.includes(id),
      });
    }

    // 0b. Lịch chụp vừa có khách gửi biên lai cọc chờ duyệt (Ưu tiên cao)
    const pendingReceipts = bookings.filter(b => b.status === 'cho_xac_nhan_coc');
    pendingReceipts.slice(0, 5).forEach(b => {
      const id = `receipt-pending-${b.id}`;
      list.push({
        id,
        type: 'urgent',
        title: `${b.clientName} đã gửi biên lai cọc!`,
        message: `Lịch ngày ${b.eventDate} đang chờ đối soát xác nhận khóa lịch.`,
        timeAgo: 'Chờ duyệt cọc',
        bookingId: b.id,
        actionUrl: '/dashboard',
        isRead: readIds.includes(id),
      });
    });

    // 0c. Lịch chụp mới tạo / đang chờ cọc (Mới hỏi / Chờ cọc)
    const newLeads = bookings.filter(
      b =>
        !b.is_deleted &&
        (b.status === 'lead' || b.status === 'cho_coc')
    );
    newLeads.slice(0, 5).forEach(b => {
      const id = `new-lead-${b.id}`;
      list.push({
        id,
        type: 'schedule',
        title: `Lịch mới: ${b.clientName}`,
        message: `Ngày chụp ${b.eventDate} • Giá trị ${Number(b.packagePrice || 0).toLocaleString('vi-VN')} đ (Đang chờ cọc).`,
        timeAgo: 'Mới hỏi',
        bookingId: b.id,
        actionUrl: '/dashboard',
        isRead: readIds.includes(id),
      });
    });

    // 0d. Các lịch chụp có thay đổi / cập nhật mới trong 24 giờ qua
    const nowMs = Date.now();
    const recentlyUpdated = bookings.filter(b => {
      if (b.is_deleted || b.status === 'cancelled' || (b.status as any) === 'da_huy') return false;
      if (b.status === 'lead' || b.status === 'cho_coc' || b.status === 'cho_xac_nhan_coc') return false;
      const ts = b.updated_at || b.created_at;
      if (!ts) return false;
      const diffHours = (nowMs - new Date(ts).getTime()) / (1000 * 60 * 60);
      return diffHours >= 0 && diffHours <= 24;
    });
    recentlyUpdated.slice(0, 3).forEach(b => {
      const id = `recent-update-${b.id}-${b.status}`;
      list.push({
        id,
        type: 'schedule',
        title: `Cập nhật lịch: ${b.clientName}`,
        message: `Đã ghi nhận thay đổi mới cho ca chụp ngày ${b.eventDate}.`,
        timeAgo: 'Vừa cập nhật',
        bookingId: b.id,
        actionUrl: '/dashboard',
        isRead: readIds.includes(id),
      });
    });

    // 1. Quét show hôm nay
    const todayShoots = bookings.filter(b => b.eventDate === todayStr && b.status !== 'cancelled' && b.status !== 'da_huy');
    if (todayShoots.length > 0) {
      list.push({
        id: `today-shoots-${todayStr}`,
        type: 'schedule',
        title: `Hôm nay có ${todayShoots.length} show chụp!`,
        message: todayShoots.map(s => `${s.clientName} (${s.startTime || '08:00'})`).join(', '),
        timeAgo: 'Hôm nay',
        actionUrl: '/dashboard',
        isRead: readIds.includes(`today-shoots-${todayStr}`),
      });
    }

    // 2. Quét show ngày mai để chuẩn bị máy
    const tomorrowShoots = bookings.filter(b => b.eventDate === tomorrowStr && b.status !== 'cancelled' && b.status !== 'da_huy');
    if (tomorrowShoots.length > 0) {
      list.push({
        id: `tomorrow-shoots-${tomorrowStr}`,
        type: 'schedule',
        title: `Ngày mai có ${tomorrowShoots.length} lịch bấm máy`,
        message: `Khách: ${tomorrowShoots.map(s => s.clientName).join(', ')}. Kiểm tra sạc pin & thiết bị!`,
        timeAgo: 'Ngày mai',
        actionUrl: '/dashboard',
        isRead: readIds.includes(`tomorrow-shoots-${tomorrowStr}`),
      });
    }

    // 3. Khách hàng đã khóa phiên chọn ảnh (Proofing Locked) - Cần retouch ngay
    bookings.forEach(b => {
      if (b.proofing_session?.is_locked) {
        const id = `proofing-locked-${b.id}`;
        list.push({
          id,
          type: 'urgent',
          title: `Khách "${b.clientName}" đã chốt chọn ảnh!`,
          message: `Đã chọn ${b.proofing_session.items?.length || 0} ảnh. Sẵn sàng cho khâu hậu kỳ màu sắc.`,
          timeAgo: 'Cần xử lý',
          bookingId: b.id,
          actionUrl: '/dashboard',
          isRead: readIds.includes(id),
        });
      }
    });

    // 4. Show đã chụp xong cần trả file hoặc quá hạn bàn giao
    bookings.forEach(b => {
      if ((b.status === 'shot' || b.status === 'editing') && !b.drive_delivery_link) {
        const eventDateObj = new Date(b.eventDate);
        const diffDays = Math.floor((today.getTime() - eventDateObj.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays >= 3) {
          const id = `delivery-pending-${b.id}`;
          list.push({
            id,
            type: 'urgent',
            title: `Show "${b.clientName}" chưa bàn giao ảnh!`,
            message: `Đã chụp cách đây ${diffDays} ngày. Vui lòng cập nhật link Google Drive/Pixieset.`,
            timeAgo: `${diffDays} ngày trước`,
            bookingId: b.id,
            actionUrl: '/dashboard',
            isRead: readIds.includes(id),
          });
        }
      }
    });

    // 5. Khách hàng còn nợ tiền sau khi trả ảnh
    const debtShoots = bookings.filter(b => {
      const pkg = Number(b.packagePrice || 0);
      const paid = Number(b.paidAmount || b.depositAmount || 0);
      return (b.status === 'da_tra_file' || b.status === 'done' || b.status === 'hoan_thanh') && pkg > paid;
    });

    if (debtShoots.length > 0) {
      const totalDebt = debtShoots.reduce((acc, s) => acc + (Number(s.packagePrice || 0) - Number(s.paidAmount || s.depositAmount || 0)), 0);
      const id = `client-debt-batch-${todayStr}`;
      list.push({
        id,
        type: 'finance',
        title: `${debtShoots.length} khách chưa quyết toán công nợ`,
        message: `Tổng số tiền chưa thu: ${totalDebt.toLocaleString('vi-VN')} đ. Nhấn gửi Zalo nhắc nợ 1-chạm.`,
        timeAgo: 'Tài chính',
        actionUrl: '/dashboard',
        isRead: readIds.includes(id),
      });
    }

    // 6. Thù lao ê-kíp chưa thanh toán
    let unpaidCrewCount = 0;
    let unpaidCrewTotal = 0;
    bookings.forEach(b => {
      if (Array.isArray(b.crew_assignments)) {
        b.crew_assignments.forEach(c => {
          if (!c.is_paid) {
            unpaidCrewCount++;
            const fee = c.fee_type === 'percent'
              ? Math.round((Number(b.packagePrice || 0) * Number(c.fee || 0)) / 100)
              : Number(c.fee || 0);
            unpaidCrewTotal += fee;
          }
        });
      }
    });

    if (unpaidCrewCount > 0) {
      const id = `unpaid-crew-batch-${todayStr}`;
      list.push({
        id,
        type: 'finance',
        title: `${unpaidCrewCount} khoản thù lao ê-kíp chưa trả`,
        message: `Tổng ${unpaidCrewTotal.toLocaleString('vi-VN')} đ đang chờ quyết toán cho thợ/makeup.`,
        timeAgo: 'Bảng lương',
        actionUrl: '/dashboard/payroll',
        isRead: readIds.includes(id),
      });
    }

    // 7. Cảnh báo cấu hình Telegram Bot (chỉ hiện cho Quản lý Studio hoặc Freelancer, trỏ đúng trang cài đặt)
    if (isStudioAdmin || isFreelancer) {
      const telegramConfig = getTelegramConfig(isFreelancer ? null : currentStudio?.id);
      if (!telegramConfig.isEnabled || !telegramConfig.botToken.trim()) {
        const id = 'telegram-bot-setup-reminder';
        list.push({
          id,
          type: 'system',
          title: 'Kích hoạt Telegram Bot miễn phí',
          message: isFreelancer
            ? 'Kết nối Telegram cá nhân trong Cài đặt để nhận thông báo lịch mới & tiền cọc tức thì.'
            : 'Kết nối Telegram Bot để nhận thông báo cọc tiền & lịch mới tức thì về điện thoại.',
          timeAgo: 'Gợi ý',
          actionUrl: isFreelancer ? '/dashboard/settings' : '/dashboard/studio-settings?tab=integrations',
          isRead: readIds.includes(id),
        });
      }
    }

    return list;
  }, [bookings, readIds, currentStudio?.id, isStudioAdmin, isFreelancer, pendingJoinCount]);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'all') return notifications;
    return notifications.filter(n => n.type === activeFilter);
  }, [notifications, activeFilter]);

  const handleMarkAllAsRead = () => {
    const allIds = notifications.map(n => n.id);
    setReadIds(allIds);
    try {
      localStorage.setItem('lensy_read_notifications', JSON.stringify(allIds));
    } catch (e) { }
  };

  const handleNotificationClick = (item: AppNotification) => {
    // Đánh dấu đã đọc
    if (!readIds.includes(item.id)) {
      const newRead = [...readIds, item.id];
      setReadIds(newRead);
      try {
        localStorage.setItem('lensy_read_notifications', JSON.stringify(newRead));
      } catch (e) { }
    }

    setIsOpen(false);

    if (item.bookingId && onOpenBookingDetail) {
      onOpenBookingDetail(item.bookingId);
    } else if (item.actionUrl) {
      navigate(item.actionUrl);
    }
  };

  const getTypeIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'urgent':
        return <AlertTriangle className="w-4 h-4 text-rose-500" />;
      case 'schedule':
        return <Calendar className="w-4 h-4 text-amber-500" />;
      case 'finance':
        return <DollarSign className="w-4 h-4 text-emerald-500" />;
      case 'system':
        return <Bot className="w-4 h-4 text-sky-500" />;
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Nút Chuông Thông Báo */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 dark:border-white/10 bg-white/90 dark:bg-zinc-900/60 backdrop-blur-xl text-gray-600 dark:text-zinc-300 hover:text-orange-500 dark:hover:text-orange-400 hover:border-orange-500/30 transition-all cursor-pointer shadow-2xs"
        title="Trung tâm thông báo"
      >
        <Bell className="h-4 w-4 stroke-[2.2]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white shadow-xs animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="fixed top-16 right-4 left-4 sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-2 w-auto sm:w-96 rounded-2xl bg-white dark:bg-zinc-950/95 backdrop-blur-2xl border border-gray-200 dark:border-white/10 shadow-[0_12px_40px_0_rgba(0,0,0,0.45)] z-50 text-xs overflow-hidden animate-fadeIn">
          {/* Header */}
          <div className="p-3.5 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between bg-gray-50/70 dark:bg-zinc-900/50">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-orange-500/10 text-orange-500">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-gray-900 dark:text-white text-xs">Trung Tâm Thông Báo</h4>
                <p className="text-[10px] text-gray-500 dark:text-zinc-400">
                  {unreadCount > 0 ? `${unreadCount} thông báo cần chú ý` : 'Đã xem hết thông báo'}
                </p>
              </div>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="text-[10px] font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer flex items-center gap-1"
              >
                <Check className="w-3 h-3" />
                <span>Đã đọc hết</span>
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 p-2 border-b border-gray-100 dark:border-zinc-800/60 overflow-x-auto text-[10px] font-semibold bg-white dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${activeFilter === 'all'
                  ? 'bg-orange-500 text-white font-bold'
                  : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-900'
                }`}
            >
              Tất cả ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('urgent')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${activeFilter === 'urgent'
                  ? 'bg-rose-500 text-white font-bold'
                  : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-900'
                }`}
            >
              Khẩn cấp
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('schedule')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${activeFilter === 'schedule'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-900'
                }`}
            >
              Lịch chụp
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('finance')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${activeFilter === 'finance'
                  ? 'bg-emerald-600 text-white font-bold'
                  : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-zinc-900'
                }`}
            >
              Tài chính
            </button>
          </div>

          {/* Notification List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-gray-100 dark:divide-zinc-800/60">
            {filteredNotifications.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto opacity-70" />
                <p className="font-semibold text-gray-700 dark:text-zinc-300 text-xs">Mọi thứ đều ổn!</p>
                <p className="text-[11px] text-gray-400 dark:text-zinc-500">
                  Không có sự kiện hoặc công nợ nào tồn đọng cần xử lý.
                </p>
              </div>
            ) : (
              filteredNotifications.map(item => (
                <div
                  key={item.id}
                  onClick={() => handleNotificationClick(item)}
                  className={`p-3 transition-colors cursor-pointer flex items-start gap-3 hover:bg-orange-50/50 dark:hover:bg-zinc-900/70 ${item.isRead ? 'opacity-65' : 'bg-orange-500/5 font-medium'
                    }`}
                >
                  <div className="mt-0.5 p-1.5 rounded-lg bg-gray-100 dark:bg-zinc-800/80 flex-shrink-0">
                    {getTypeIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <h5 className="font-bold text-gray-900 dark:text-zinc-100 text-xs truncate">
                        {item.title}
                      </h5>
                      <span className="text-[9px] text-gray-400 dark:text-zinc-500 whitespace-nowrap">
                        {item.timeAgo}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                  {!item.isRead && (
                    <span className="w-2 h-2 rounded-full bg-orange-500 mt-1.5 flex-shrink-0" />
                  )}
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="p-2.5 border-t border-gray-100 dark:border-zinc-800/60 bg-gray-50/60 dark:bg-zinc-900/40 flex items-center justify-between text-[10px]">
            <span className="text-gray-400 dark:text-zinc-500 flex items-center gap-1 font-mono">
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>Lensy Real-time Scanner</span>
            </span>
            <button
              type="button"
              onClick={() => navigate('/dashboard/studio-settings?tab=integrations')}
              className="text-orange-600 dark:text-orange-400 hover:underline font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>Cài đặt Bot</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
