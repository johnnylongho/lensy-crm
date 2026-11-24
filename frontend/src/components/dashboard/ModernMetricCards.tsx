import React, { useMemo } from 'react';
import {
  TrendingUp,
  Calendar,
  CreditCard,
  Award,
  ArrowUpRight,
  ShieldAlert,
  Clock,
  Sparkles,
  Camera,
  CheckCircle2,
} from 'lucide-react';
import { CalendarEvent } from '../../types';
import { calculateStudioKPIs, formatVND } from '../../utils/finance';
import { useWorkspace } from '../../context/WorkspaceContext';

interface ModernMetricCardsProps {
  events: CalendarEvent[];
  onOpenCreateShow: () => void;
}

/**
 * Biểu đồ Sparkline SVG động tính toán chính xác 100% theo chuỗi số liệu thực tế
 */
interface SparklineProps {
  id: string;
  values: number[];
  color: string;
  gradientFrom: string;
  gradientTo: string;
  tooltipText?: string;
}

const MetricSparkline: React.FC<SparklineProps> = ({
  id,
  values,
  color,
  gradientFrom,
  gradientTo,
  tooltipText,
}) => {
  const width = 80;
  const height = 40;
  const paddingY = 4;

  const validValues = values && values.length > 0 ? values : [0, 0, 0, 0, 0, 0];
  const minVal = Math.min(...validValues);
  const maxVal = Math.max(...validValues);
  const range = maxVal - minVal;

  const points = validValues.map((val, idx) => {
    const x = validValues.length === 1 ? width / 2 : (idx / (validValues.length - 1)) * width;
    const normalized = range === 0 ? 0.5 : (val - minVal) / range;
    const y = height - paddingY - normalized * (height - 2 * paddingY);
    return { x, y, val };
  });

  let linePath = '';
  let areaPath = '';

  if (points.length <= 1) {
    const y = points.length === 1 ? points[0].y : height / 2;
    linePath = `M 0,${y} L ${width},${y}`;
    areaPath = `M 0,${y} L ${width},${y} L ${width},${height} L 0,${height} Z`;
  } else {
    let d = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? 0 : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    linePath = d;
    const last = points[points.length - 1];
    const first = points[0];
    areaPath = `${d} L ${last.x.toFixed(1)},${height} L ${first.x.toFixed(1)},${height} Z`;
  }

  const lastPoint = points[points.length - 1];

  return (
    <div className="w-20 h-10 shrink-0 cursor-help" title={tooltipText}>
      <svg className="w-full h-full overflow-visible" viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={gradientFrom} stopOpacity="0.4" />
            <stop offset="100%" stopColor={gradientTo} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#spark-${id})`} />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Điểm nút chấm tròn biểu thị giá trị thực tế mới nhất */}
        <circle
          cx={lastPoint.x}
          cy={lastPoint.y}
          r="3"
          fill={color}
          className="animate-pulse"
        />
      </svg>
    </div>
  );
};

export const ModernMetricCards: React.FC<ModernMetricCardsProps> = ({
  events,
  onOpenCreateShow,
}) => {
  const { role, isMember } = useWorkspace();
  const kpis = calculateStudioKPIs(events);
  const isMemberRole = role === 'member' || isMember;

  // Tính toán chuỗi dữ liệu thực tế cho 4 biểu đồ Sparkline theo 6 tháng gần nhất
  const trendsData = useMemo(() => {
    const validEvents = events.filter(
      e => e.status !== 'cancelled' && (e.status as any) !== 'da_huy'
    );

    // Xác định mốc thời gian muộn nhất từ danh sách ca chụp thực tế
    let latestTime = Date.now();
    validEvents.forEach(e => {
      if (e.eventDate) {
        const t = new Date(e.eventDate).getTime();
        if (!isNaN(t) && t > latestTime) latestTime = t;
      }
    });

    const base = new Date(latestTime);
    const monthsList: string[] = [];
    const monthMap: Record<string, { collected: number; contract: number; count: number; completed: number }> = {};

    for (let i = 5; i >= 0; i--) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
      const mStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthsList.push(mStr);
      monthMap[mStr] = { collected: 0, contract: 0, count: 0, completed: 0 };
    }

    // Đổ dữ liệu thật từ các sự kiện vào từng tháng
    validEvents.forEach(e => {
      const d = e.eventDate || e.created_at;
      if (!d) return;
      const mStr = d.slice(0, 7);
      if (monthMap[mStr]) {
        monthMap[mStr].collected += Number(e.paidAmount || 0);
        monthMap[mStr].contract += Number(e.packagePrice || 0);
        monthMap[mStr].count += 1;
        if (e.status === 'done' || e.status === 'hoan_thanh' || e.status === 'da_chot') {
          monthMap[mStr].completed += 1;
        }
      }
    });

    // 1. Doanh thu lũy kế thực thu (Cumulative Cash Collected)
    let cumulative = 0;
    const revenueValues = monthsList.map(m => {
      cumulative += monthMap[m].collected;
      return cumulative;
    });

    // 2. Số lượng ca chụp thực tế theo tháng (Shoots Count)
    const shootsValues = monthsList.map(m => monthMap[m].count);

    // 3. Tỷ lệ an toàn cọc & dòng tiền theo tháng (Collection Rate %)
    const debtSafetyValues = monthsList.map(m => {
      const { collected, contract } = monthMap[m];
      return contract > 0 ? Math.round((collected / contract) * 100) : (collected > 0 ? 100 : 0);
    });

    // 4. Số ca hoàn tất bàn giao thực tế (Completed Shows Count)
    const completionValues = monthsList.map(m => monthMap[m].completed);

    // Tăng trưởng doanh thu thực tế so với tháng trước
    const curMonthKey = monthsList[monthsList.length - 1];
    const prevMonthKey = monthsList[monthsList.length - 2];
    const curRevenue = monthMap[curMonthKey]?.collected || 0;
    const prevRevenue = monthMap[prevMonthKey]?.collected || 0;
    let growthRate = 0;
    if (prevRevenue > 0) {
      growthRate = Math.round(((curRevenue - prevRevenue) / prevRevenue) * 100);
    } else if (curRevenue > 0) {
      growthRate = 100;
    }

    return {
      revenueValues,
      shootsValues,
      debtSafetyValues,
      completionValues,
      growthRate,
    };
  }, [events]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* Card 1: Dòng Tiền Thực Nhận */}
      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-all group">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm shadow-orange-500/20">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider block">
                Doanh Thu Thực Thu
              </span>
              <span className={`text-[11px] font-semibold flex items-center gap-0.5 ${
                trendsData.growthRate >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}>
                <span>{trendsData.growthRate >= 0 ? `↑ +${trendsData.growthRate}%` : `↓ ${trendsData.growthRate}%`}</span>
                <span className="text-slate-400 font-normal">so với tháng trước</span>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <div className="min-w-0 flex-1">
            {isMemberRole ? (
              <div className="text-lg font-bold text-slate-400 py-1 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-500" />
                <span>Chỉ Quản Lý</span>
              </div>
            ) : (
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight font-sans tabular-nums whitespace-nowrap">
                {formatVND(kpis.totalCollected)}
              </div>
            )}
            <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              Đã thu: <strong className="text-emerald-600 dark:text-emerald-400">{kpis.collectionRate}%</strong>
              {!isMemberRole && (
                <>
                  {' '}· Lợi nhuận: <strong className="text-slate-800 dark:text-zinc-200">+{formatVND(kpis.netProfit)}</strong>
                </>
              )}
            </div>
          </div>

          {/* Biểu đồ Sparkline Doanh Thu Thực Thu theo số liệu thực tế */}
          <MetricSparkline
            id="revenue"
            values={trendsData.revenueValues}
            color="#f97316"
            gradientFrom="#f97316"
            gradientTo="#f97316"
            tooltipText={`Xu hướng doanh thu lũy kế thực tế: ${formatVND(kpis.totalCollected)}`}
          />
        </div>

        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          <span>Tổng giá trị hợp đồng:</span>
          <span className="font-bold text-slate-800 dark:text-zinc-200 font-sans tabular-nums">
            {isMemberRole ? '***' : formatVND(kpis.totalContractValue)}
          </span>
        </div>
      </div>

      {/* Card 2: Lịch Chụp & Ca Hôm Nay */}
      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-all group">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-blue-500/20">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider block">
                Tổng Lịch Chụp
              </span>
              <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                Tháng này: {kpis.totalThisMonth} ca
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <div className="min-w-0 flex-1">
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight font-sans tabular-nums">
              {events.filter(e => e.status !== 'cancelled' && (e.status as any) !== 'da_huy').length}{' '}
              <span className="text-sm font-semibold text-slate-400">ca</span>
            </div>
            <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1 flex items-center gap-1.5 truncate">
              {kpis.todayShowsCount > 0 ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0 animate-pulse" />
                  <span>
                    Hôm nay: <strong className="text-slate-800 dark:text-zinc-200">{kpis.todayShowsCount} ca</strong> ({kpis.todayNextTime || '08:00'})
                  </span>
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Hôm nay không có lịch chụp</span>
                </>
              )}
            </div>
          </div>

          {/* Biểu đồ Sparkline Tổng Số Ca Chụp theo số liệu thực tế */}
          <MetricSparkline
            id="shoots"
            values={trendsData.shootsValues}
            color="#3b82f6"
            gradientFrom="#3b82f6"
            gradientTo="#3b82f6"
            tooltipText={`Phân bổ số ca chụp thực tế qua 6 tháng (Tháng này: ${kpis.totalThisMonth} ca)`}
          />
        </div>

        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          <span>Chờ xử lý / Đặt cọc:</span>
          <span className="font-bold text-amber-600 dark:text-amber-400 font-sans tabular-nums">
            {kpis.pendingDepositCount} ca
          </span>
        </div>
      </div>

      {/* Card 3: Tỷ Lệ Cọc & Công Nợ */}
      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-all group">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm shadow-emerald-500/20">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider block">
                Cọc & Công Nợ
              </span>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                Tỷ lệ an toàn cao
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <div className="min-w-0 flex-1">
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight font-sans tabular-nums">
              {kpis.collectionRate}%
            </div>
            <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              Chờ thu: <strong className="text-rose-500 font-sans">{formatVND(kpis.totalDebt)}</strong>
            </div>
          </div>

          {/* Biểu đồ Sparkline Tỷ Lệ Cọc & Thu Hồi Dòng Tiền theo số liệu thực tế */}
          <MetricSparkline
            id="deposit"
            values={trendsData.debtSafetyValues}
            color="#10b981"
            gradientFrom="#10b981"
            gradientTo="#10b981"
            tooltipText={`Tỷ lệ an toàn thu cọc & thanh toán thực tế: ${kpis.collectionRate}%`}
          />
        </div>

        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          <span>Tiến độ thu cọc:</span>
          <div className="w-24 bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, kpis.collectionRate)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card 4: Hiệu Suất Hoàn Tất Ca Chụp */}
      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-all group">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 text-white flex items-center justify-center shadow-sm shadow-purple-500/20">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider block">
                Hiệu Suất Ekip
              </span>
              <span className="text-[11px] font-semibold text-purple-600 dark:text-purple-400">
                Chất lượng bàn giao
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <div className="min-w-0 flex-1">
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight font-sans tabular-nums">
              {kpis.completionRate > 0 ? `${kpis.completionRate}%` : '100%'}
            </div>
            <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              Đã bàn giao: <strong className="text-slate-800 dark:text-zinc-200">{kpis.completedThisMonth} ca</strong> trong tháng
            </div>
          </div>

          {/* Biểu đồ Sparkline Ca Bàn Giao Hoàn Tất theo số liệu thực tế */}
          <MetricSparkline
            id="completion"
            values={trendsData.completionValues}
            color="#a855f7"
            gradientFrom="#a855f7"
            gradientTo="#a855f7"
            tooltipText={`Số ca hoàn tất bàn giao thực tế: ${kpis.completedThisMonth} ca trong tháng`}
          />
        </div>

        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          <span>Tình trạng ekip:</span>
          <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Sẵn sàng tác chiến</span>
          </span>
        </div>
      </div>
    </div>
  );
};

