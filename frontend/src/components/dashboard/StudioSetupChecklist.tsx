import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  Copy,
  Package,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

/**
 * Checklist hướng dẫn 4 bước thiết lập Studio dành cho Quản lý Studio mới khởi tạo.
 * Tự động ẩn khi hoàn tất đủ 4/4 bước hoặc khi người dùng chủ động đóng.
 */
export const StudioSetupChecklist: React.FC = () => {
  const navigate = useNavigate();
  const { currentStudio, isStudioAdmin } = useWorkspace();

  const [isLoading, setIsLoading] = useState(true);
  const [isDismissed, setIsDismissed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [hasPackages, setHasPackages] = useState(false);
  const [hasGears, setHasGears] = useState(false);
  const [hasMembers, setHasMembers] = useState(false);

  const hasProfile = Boolean(
    currentStudio?.address?.trim() &&
      (currentStudio?.phone?.trim() ||
        currentStudio?.cover_image ||
        currentStudio?.logo_url)
  );

  useEffect(() => {
    if (!currentStudio?.id) {
      setIsLoading(false);
      return;
    }

    try {
      const hidden = localStorage.getItem(`lensy_hide_setup_checklist_${currentStudio.id}`);
      if (hidden === '1') {
        setIsDismissed(true);
        setIsLoading(false);
        return;
      }
    } catch {
      // ignore localStorage errors
    }

    if (!isSupabaseConfigured || !isStudioAdmin) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    const checkProgress = async () => {
      try {
        const [pkgRes, gearRes, memRes] = await Promise.all([
          supabase
            .from('packages')
            .select('id', { count: 'exact', head: true })
            .eq('studio_id', currentStudio.id),
          supabase
            .from('gears')
            .select('id', { count: 'exact', head: true })
            .eq('studio_id', currentStudio.id),
          supabase
            .from('studio_members')
            .select('id', { count: 'exact', head: true })
            .eq('studio_id', currentStudio.id),
        ]);

        if (!cancelled) {
          setHasPackages((pkgRes.count || 0) > 0);
          setHasGears((gearRes.count || 0) > 0);
          setHasMembers((memRes.count || 0) > 0);
        }
      } catch (err) {
        console.warn('[StudioSetupChecklist] Lỗi kiểm tra tiến độ thiết lập:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    checkProgress();
    return () => {
      cancelled = true;
    };
  }, [currentStudio?.id, isStudioAdmin]);

  if (!isStudioAdmin || !currentStudio || isDismissed || isLoading) {
    return null;
  }

  const steps = [
    {
      id: 'profile',
      title: 'Hồ sơ Studio & Ảnh bìa',
      desc: 'Điền địa chỉ, hotline, logo & ảnh bìa trang đặt lịch',
      done: hasProfile,
      icon: Building2,
      actionLabel: 'Thiết lập',
      onClick: () => navigate('/dashboard/studio-settings'),
    },
    {
      id: 'packages',
      title: 'Khởi tạo Gói dịch vụ',
      desc: 'Tạo bảng giá gói chụp để báo giá & nhận lịch',
      done: hasPackages,
      icon: Package,
      actionLabel: 'Tạo gói',
      onClick: () => navigate('/dashboard/packages'),
    },
    {
      id: 'gears',
      title: 'Khai báo Kho thiết bị',
      desc: 'Thêm máy ảnh, ống kính để kiểm soát xung đột lịch',
      done: hasGears,
      icon: Camera,
      actionLabel: 'Thêm máy',
      onClick: () => navigate('/dashboard/gears'),
    },
    {
      id: 'members',
      title: 'Thêm Nhân sự / Mời Ekip',
      desc: 'Gửi mã mời cho thợ chụp & MUA gia nhập Studio',
      done: hasMembers,
      icon: Users,
      actionLabel: 'Quản lý ekip',
      onClick: () => navigate('/dashboard/studio-settings'),
    },
  ];

  const completedCount = steps.filter(s => s.done).length;
  if (completedCount === steps.length) {
    return null;
  }

  const progressPct = Math.round((completedCount / steps.length) * 100);

  const handleDismiss = () => {
    setIsDismissed(true);
    try {
      localStorage.setItem(`lensy_hide_setup_checklist_${currentStudio.id}`, '1');
    } catch {
      // ignore
    }
  };

  const handleCopyInvite = async () => {
    if (!currentStudio.invite_code) return;
    try {
      await navigator.clipboard.writeText(currentStudio.invite_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-zinc-900/70 border border-orange-200/80 dark:border-orange-500/25 p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-orange-500/20">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Hoàn thiện thiết lập Studio: {currentStudio.name}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300 border border-orange-200/80 dark:border-orange-500/30 tabular-nums">
                {completedCount}/{steps.length} bước ({progressPct}%)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Không gian quản trị đã sẵn sàng. Hoàn tất 4 bước dưới đây để vận hành Studio trơn tru.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {currentStudio.invite_code && (
            <button
              type="button"
              onClick={handleCopyInvite}
              className="px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 dark:bg-orange-500/10 dark:hover:bg-orange-500/20 border border-orange-200/80 dark:border-orange-500/30 text-orange-700 dark:text-orange-300 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Sao chép mã mời Ekip"
            >
              {copiedCode ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Đã copy: {currentStudio.invite_code}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="font-mono">Mã mời: {currentStudio.invite_code}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Ẩn hướng dẫn thiết lập"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-500 transition-all duration-300"
          style={{ width: `${Math.max(8, progressPct)}%` }}
        />
      </div>

      {/* 4 Step Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {steps.map(step => {
          const Icon = step.icon;
          return (
            <button
              key={step.id}
              type="button"
              onClick={step.onClick}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 group ${
                step.done
                  ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/40'
                  : 'bg-slate-50/80 dark:bg-zinc-800/40 border-slate-200/80 dark:border-white/10 hover:border-orange-400/70 hover:bg-orange-50/40 dark:hover:bg-orange-500/5'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    step.done
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white dark:bg-zinc-800 text-orange-600 dark:text-orange-400 border border-slate-200/80 dark:border-white/10'
                  }`}
                >
                  {step.done ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-3.5 h-3.5" />}
                </div>
                <span
                  className={`text-[10px] font-bold flex items-center gap-0.5 ${
                    step.done
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-orange-600 dark:text-orange-400 group-hover:translate-x-0.5 transition-transform'
                  }`}
                >
                  <span>{step.done ? 'Đã xong' : step.actionLabel}</span>
                  {!step.done && <ChevronRight className="w-3 h-3" />}
                </span>
              </div>

              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {step.title}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  {step.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
