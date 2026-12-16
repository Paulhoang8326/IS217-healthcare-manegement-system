import React, { useState, useEffect } from 'react';
import { getAppointments } from '../../services/appointmentService';
import { getRevenueReport } from '../../services/reportService';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar,
  Activity,
  CheckCircle,
  DollarSign,
  RefreshCw,
  Info,
  Users,
  Clock,
  ChevronRight
} from 'lucide-react';

// Pseudo-random hashing helper for realistic date-based mock data seeding
const getPseudoRandom = (str: string, seed: number) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(Math.sin(hash + seed));
};

const AdminDashboardPage: React.FC = () => {
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = new Date();
    const offset = today.getTimezoneOffset();
    const localToday = new Date(today.getTime() - offset * 60 * 1000);
    return localToday.toISOString().split('T')[0];
  });

  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [appointmentsList, setAppointmentsList] = useState<any[]>([]);
  const [kpi, setKpi] = useState({
    scheduled: 142,
    examining: 24,
    completed: 96,
    revenueToday: 18450000,
  });
  const [dailyRevenue, setDailyRevenue] = useState([
    { date: 'T2', dateStr: '', amount: 12500000 },
    { date: 'T3', dateStr: '', amount: 15200000 },
    { date: 'T4', dateStr: '', amount: 9800000 },
    { date: 'T5', dateStr: '', amount: 18450000 },
    { date: 'T6', dateStr: '', amount: 14000000 },
    { date: 'T7', dateStr: '', amount: 8500000 },
    { date: 'CN', dateStr: '', amount: 6200000 },
  ]);
  const [monthlyRevenue, setMonthlyRevenue] = useState<Array<{ month: string; amount: number }>>([]);
  
  const [hoveredDailyIdx, setHoveredDailyIdx] = useState<number | null>(null);
  const [hoveredMonthlyIdx, setHoveredMonthlyIdx] = useState<number | null>(null);

  const targetYear = selectedDate ? new Date(selectedDate).getFullYear() : new Date().getFullYear();

  // Helper formatting functions
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
      .format(val)
      .replace('₫', 'VNĐ');
  };

  const formatShortCurrency = (val: number) => {
    if (val >= 1000000000) {
      return (val / 1000000000).toFixed(1) + 'B';
    }
    if (val >= 1000000) {
      return (val / 1000000).toFixed(1) + 'M';
    }
    if (val >= 1000) {
      return (val / 1000).toFixed(0) + 'K';
    }
    return val.toString();
  };

  const fetchData = async (targetDateStr: string) => {
    setLoading(true);
    try {
      // 1. Fetch appointments from API
      const appointments = await getAppointments();
      const apps = Array.isArray(appointments) ? appointments : [];
      setAppointmentsList(apps);
      
      let scheduled = 0;
      let examining = 0;
      let completed = 0;
      
      apps.forEach((app: any) => {
        if (app.scheduleDate === targetDateStr) {
          const appStatus = app.status;
          if (appStatus === 'CONFIRMED' || appStatus === 'PENDING') {
            scheduled++;
          } else if (appStatus === 'IN_PROGRESS' || appStatus === 'CHECKED_IN') {
            examining++;
          } else if (appStatus === 'COMPLETED') {
            completed++;
          }
        }
      });

      // 2. Fetch daily revenue for 7 days leading up to selectedDate
      const targetDate = new Date(targetDateStr);
      const dailyList: Array<{ date: string; dateStr: string; amount: number }> = [];
      
      for (let i = 6; i >= 0; i--) {
        const d = new Date(targetDate);
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const dayNum = d.getDay();
        const label = dayNum === 0 ? 'CN' : `T${dayNum + 1}`;
        dailyList.push({ date: label, dateStr: dateStr, amount: 0 });
      }
      
      const fromDateStr = dailyList[0].dateStr;
      const dailyReport = await getRevenueReport({ fromDate: fromDateStr, toDate: targetDateStr });
      
      let revenueToday = 0;
      if (dailyReport && Array.isArray(dailyReport.revenueByDate)) {
        const selectedDayBreakdown = dailyReport.revenueByDate.find((item: any) => item.key === targetDateStr);
        if (selectedDayBreakdown) {
          revenueToday = Number(selectedDayBreakdown.totalAmount) || 0;
        }
        
        dailyReport.revenueByDate.forEach((item: any) => {
          const existing = dailyList.find(d => d.dateStr === item.key);
          if (existing) {
            existing.amount = Number(item.totalAmount) || 0;
          }
        });
      }

      // 3. Fetch monthly revenue
      const firstDayOfYearStr = `${targetYear}-01-01`;
      const lastDayOfYearStr = `${targetYear}-12-31`;
      const monthlyReport = await getRevenueReport({ fromDate: firstDayOfYearStr, toDate: lastDayOfYearStr });
      
      const monthlyList = Array.from({ length: 12 }, (_, i) => ({
        month: `Tháng ${i + 1}`,
        amount: 0
      }));
      
      if (monthlyReport && Array.isArray(monthlyReport.revenueByDate)) {
        monthlyReport.revenueByDate.forEach((item: any) => {
          const itemDate = new Date(item.key);
          if (itemDate.getFullYear() === targetYear) {
            const monthIdx = itemDate.getMonth();
            monthlyList[monthIdx].amount += Number(item.totalAmount) || 0;
          }
        });
      }
      
      const hasRealAppointments = apps.some((a: any) => a.scheduleDate === targetDateStr);
      const hasRealRevenue = dailyList.some(d => d.amount > 0) || monthlyList.some(m => m.amount > 0);
      
      if (hasRealAppointments || hasRealRevenue) {
        setKpi({
          scheduled: scheduled,
          examining: examining,
          completed: completed,
          revenueToday: revenueToday,
        });
        
        setDailyRevenue(dailyList);
        setMonthlyRevenue(monthlyList);
        setIsDemoMode(false);
      } else {
        triggerSimulationMode(targetDateStr);
      }
    } catch (error) {
      console.warn('Using simulation data fallback.', error);
      triggerSimulationMode(targetDateStr);
    } finally {
      setLoading(false);
    }
  };

  const triggerSimulationMode = (targetDateStr: string) => {
    setIsDemoMode(true);
    
    const seed = getPseudoRandom(targetDateStr, 100);
    const mockScheduled = Math.floor(60 + seed * 100);
    const mockExamining = Math.floor(10 + seed * 20);
    const mockCompleted = Math.floor(40 + seed * 70);
    const mockRevenueToday = Math.floor(8000000 + seed * 16000000);
    
    setKpi({
      scheduled: mockScheduled,
      examining: mockExamining,
      completed: mockCompleted,
      revenueToday: mockRevenueToday,
    });

    const targetDate = new Date(targetDateStr);
    const mockDaily = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(targetDate);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayNum = d.getDay();
      const label = dayNum === 0 ? 'CN' : `T${dayNum + 1}`;
      
      const daySeed = getPseudoRandom(dateStr, 200);
      const amount = Math.floor(4000000 + daySeed * 18000000);
      mockDaily.push({ date: label, dateStr: dateStr, amount });
    }
    setDailyRevenue(mockDaily);

    const mockMonthly = Array.from({ length: 12 }, (_, i) => {
      const monthSeed = getPseudoRandom(`${targetYear}-${i + 1}`, 300);
      return {
        month: `Tháng ${i + 1}`,
        amount: Math.floor(120000000 + monthSeed * 380000000)
      };
    });
    setMonthlyRevenue(mockMonthly);
  };

  useEffect(() => {
    fetchData(selectedDate);
  }, [selectedDate]);

  const maxDailyAmount = Math.max(...dailyRevenue.map(d => d.amount), 10000000);
  const maxMonthlyAmount = Math.max(...monthlyRevenue.map(m => m.amount), 100000000);

  const displaySelectedDate = () => {
    try {
      const parts = selectedDate.split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return selectedDate;
    } catch {
      return selectedDate;
    }
  };

  // Sparkline coordinates for KPI Cards
  const sparklinePoints = "0,15 15,10 30,17 45,8 60,14 75,6 90,12 100,5";

  // SVG Spline calculations for dynamic curved chart paths
  const getDailyPath = () => {
    const points = dailyRevenue.map((d, idx) => {
      const x = 40 + idx * 70;
      const y = 160 - (maxDailyAmount > 0 ? (d.amount / maxDailyAmount) * 120 : 0);
      return { x, y };
    });
    if (points.length === 0) return "";
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const cpX1 = curr.x + 35;
      const cpY1 = curr.y;
      const cpX2 = next.x - 35;
      const cpY2 = next.y;
      d += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${next.x} ${next.y}`;
    }
    return d;
  };

  const getDailyAreaPath = () => {
    const linePath = getDailyPath();
    if (!linePath) return "";
    const points = dailyRevenue.map((_, idx) => 40 + idx * 70);
    const lastX = points[points.length - 1];
    return `${linePath} L ${lastX} 180 L 40 180 Z`;
  };

  const getMonthlyPath = () => {
    const points = monthlyRevenue.map((m, idx) => {
      const x = 30 + idx * 39;
      const y = 160 - (maxMonthlyAmount > 0 ? (m.amount / maxMonthlyAmount) * 120 : 0);
      return { x, y };
    });
    if (points.length === 0) return "";
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const cpX1 = curr.x + 19;
      const cpY1 = curr.y;
      const cpX2 = next.x - 19;
      const cpY2 = next.y;
      d += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${next.x} ${next.y}`;
    }
    return d;
  };

  const getMonthlyAreaPath = () => {
    const linePath = getMonthlyPath();
    if (!linePath) return "";
    const points = monthlyRevenue.map((_, idx) => 30 + idx * 39);
    const lastX = points[points.length - 1];
    return `${linePath} L ${lastX} 180 L 30 180 Z`;
  };

  // Donut chart stroke math
  const totalApp = kpi.scheduled + kpi.examining + kpi.completed;
  const C = 2 * Math.PI * 30; // Radius = 30 -> circumference C = 188.49
  const scheduledSize = totalApp > 0 ? (kpi.scheduled / totalApp) * C : 0;
  const examiningSize = totalApp > 0 ? (kpi.examining / totalApp) * C : 0;
  const completedSize = totalApp > 0 ? (kpi.completed / totalApp) * C : 0;

  // Patient appointments inside queue list
  const todaysAppointments = appointmentsList
    .filter((app: any) => app.scheduleDate === selectedDate)
    .slice(0, 5);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4 pt-20">
        <div className="w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
        <p className="font-body text-sm font-bold text-on-surface-variant">Đang tải số liệu quản trị...</p>
      </div>
    );
  }

  return (
    <div className="pt-6 space-y-8 animate-fade-in pb-16 px-4 md:px-0 max-w-7xl mx-auto">
      {/* Dashboard Top Header Bar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-gradient-to-r from-surface-container-lowest to-surface-container-low rounded-[32px] p-6 shadow-ambient border border-outline-variant/10">
        <div>
          <h1 className="font-display font-extrabold text-2xl md:text-3xl text-on-surface tracking-tight">Tổng Quan Quản Trị</h1>
          <p className="font-body text-xs md:text-sm text-on-surface-variant/80 mt-1">
            Báo cáo thống kê thời gian thực tình hình phòng khám ngày {displaySelectedDate()}.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-start lg:justify-end">
          <div className="flex items-center gap-2.5 bg-surface-container-low px-4 py-2.5 rounded-2xl border border-outline-variant/30 shadow-inner group hover:border-primary/50 transition-all">
            <span className="font-body text-[10px] md:text-xs font-bold text-on-surface-variant uppercase tracking-wider">Xem ngày:</span>
            <input 
              type="date" 
              value={selectedDate} 
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent border-none text-on-surface font-body text-sm font-bold focus:outline-none cursor-pointer text-primary"
            />
          </div>

          <span className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-bold ${
            isDemoMode 
              ? 'bg-amber-50 text-amber-700 border border-amber-200' 
              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
          }`}>
            <span className={`w-2 h-2 rounded-full ${isDemoMode ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
            {isDemoMode ? 'Mô phỏng' : 'Thực tế'}
          </span>
          <button 
            onClick={() => fetchData(selectedDate)}
            className="flex items-center justify-center p-2.5 rounded-xl border border-outline-variant/50 hover:bg-surface-container-low text-on-surface-variant hover:text-on-surface transition-all active:scale-95 shadow-sm bg-surface-container-lowest"
            title="Tải lại dữ liệu"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards with Sparklines */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        {/* Card 1: Appointments */}
        <div className="relative overflow-hidden bg-surface-container-lowest rounded-[28px] shadow-ambient pt-7 px-6 pb-6 border border-outline-variant/10 group hover:shadow-lg transition-all duration-300">
          <div className="flex justify-between items-start mb-3 relative z-10">
            <p className="font-body text-[10px] font-bold tracking-widest uppercase text-on-surface-variant/70">Đặt lịch hẹn</p>
            <div className="p-2 rounded-xl bg-primary/10 text-primary"><Calendar className="w-4 h-4" /></div>
          </div>
          <div className="flex items-baseline justify-between mt-4 relative z-10">
            <h3 className="font-display text-3xl font-extrabold text-on-surface tracking-tight">{kpi.scheduled}</h3>
            <span className="font-body text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-primary/10 text-primary uppercase">Chờ khám</span>
          </div>
          <p className="font-body text-[10px] text-on-surface-variant/50 mt-3 relative z-10">Số lượng lịch khám xếp ca trong ngày</p>
          <svg className="absolute bottom-0 inset-x-0 h-10 w-full text-primary/10 pointer-events-none" viewBox="0 0 100 20" preserveAspectRatio="none">
            <path d={`M 0,20 L ${sparklinePoints.replace(/ /g, ' L ')} L 100,20 Z`} fill="currentColor" />
          </svg>
        </div>

        {/* Card 2: Examining */}
        <div className="relative overflow-hidden bg-surface-container-lowest rounded-[28px] shadow-ambient pt-7 px-6 pb-6 border border-outline-variant/10 group hover:shadow-lg transition-all duration-300">
          <div className="flex justify-between items-start mb-3 relative z-10">
            <p className="font-body text-[10px] font-bold tracking-widest uppercase text-on-surface-variant/70">Đang tiếp đón</p>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-500 relative">
              <Activity className="w-4 h-4 animate-pulse" />
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-4 relative z-10">
            <h3 className="font-display text-3xl font-extrabold text-on-surface tracking-tight">{kpi.examining}</h3>
            <span className="font-body text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 uppercase">Đang khám</span>
          </div>
          <p className="font-body text-[10px] text-on-surface-variant/50 mt-3 relative z-10">Bệnh nhân đang chẩn đoán lâm sàng</p>
          <svg className="absolute bottom-0 inset-x-0 h-10 w-full text-amber-500/10 pointer-events-none" viewBox="0 0 100 20" preserveAspectRatio="none">
            <path d={`M 0,20 L ${sparklinePoints.replace(/ /g, ' L ')} L 100,20 Z`} fill="currentColor" />
          </svg>
        </div>

        {/* Card 3: Completed */}
        <div className="relative overflow-hidden bg-surface-container-lowest rounded-[28px] shadow-ambient pt-7 px-6 pb-6 border border-outline-variant/10 group hover:shadow-lg transition-all duration-300">
          <div className="flex justify-between items-start mb-3 relative z-10">
            <p className="font-body text-[10px] font-bold tracking-widest uppercase text-on-surface-variant/70">Ca hoàn thành</p>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle className="w-4 h-4" /></div>
          </div>
          <div className="flex items-baseline justify-between mt-4 relative z-10">
            <h3 className="font-display text-3xl font-extrabold text-on-surface tracking-tight">{kpi.completed}</h3>
            <span className="font-body text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 uppercase">Xác nhận</span>
          </div>
          <p className="font-body text-[10px] text-on-surface-variant/50 mt-3 relative z-10">Ca khám đã nhận kết quả bệnh án</p>
          <svg className="absolute bottom-0 inset-x-0 h-10 w-full text-emerald-500/10 pointer-events-none" viewBox="0 0 100 20" preserveAspectRatio="none">
            <path d={`M 0,20 L ${sparklinePoints.replace(/ /g, ' L ')} L 100,20 Z`} fill="currentColor" />
          </svg>
        </div>

        {/* Card 4: Revenue */}
        <div className="relative overflow-hidden bg-surface-container-lowest rounded-[28px] shadow-ambient pt-7 px-6 pb-6 border border-outline-variant/10 group hover:shadow-lg transition-all duration-300">
          <div className="flex justify-between items-start mb-3 relative z-10">
            <p className="font-body text-[10px] font-bold tracking-widest uppercase text-on-surface-variant/70">Doanh thu ngày</p>
            <div className="p-2 rounded-xl bg-purple-50 text-purple-600"><DollarSign className="w-4 h-4" /></div>
          </div>
          <div className="flex items-baseline justify-between mt-4 relative z-10">
            <h3 className="font-display text-xl xl:text-2xl font-extrabold text-on-surface tracking-tight">{formatCurrency(kpi.revenueToday)}</h3>
            <span className="font-body text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-purple-50 text-purple-600 uppercase">Doanh số</span>
          </div>
          <p className="font-body text-[10px] text-on-surface-variant/50 mt-3 relative z-10">Doanh thu thực tế kết chuyển trong ngày</p>
          <svg className="absolute bottom-0 inset-x-0 h-10 w-full text-purple-500/10 pointer-events-none" viewBox="0 0 100 20" preserveAspectRatio="none">
            <path d={`M 0,20 L ${sparklinePoints.replace(/ /g, ' L ')} L 100,20 Z`} fill="currentColor" />
          </svg>
        </div>

      </div>

      {/* Side-by-Side Area Curves Chart Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* Daily Curved Spline Chart */}
        <div className="bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 flex flex-col h-[460px] border border-outline-variant/10">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">Doanh thu 7 ngày qua</h2>
              <p className="text-xs text-on-surface-variant/70 mt-0.5">Biến động miền doanh thu liên tiếp đến ngày {displaySelectedDate()}</p>
            </div>
            <span className="px-3 py-1 bg-primary/5 text-primary text-[10px] font-bold uppercase tracking-wider rounded-lg">Tuần qua</span>
          </div>

          <div className="flex-1 flex flex-col justify-end relative mt-2">
            <div className="absolute left-0 top-0 bottom-8 flex flex-col justify-between text-[10px] font-bold text-on-surface-variant/40 tracking-wider">
              <span>{formatShortCurrency(maxDailyAmount)}</span>
              <span>{formatShortCurrency(maxDailyAmount / 2)}</span>
              <span>0 VNĐ</span>
            </div>

            <div className="pl-12 h-full pb-8 border-b border-surface-container-low relative">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 480 180" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="dailyGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                
                {/* Horizontal dotted gridlines */}
                <line x1="40" y1="20" x2="460" y2="20" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />
                <line x1="40" y1="90" x2="460" y2="90" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />
                <line x1="40" y1="160" x2="460" y2="160" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />

                {/* Shaded Area spline path */}
                {maxDailyAmount > 0 && (
                  <path d={getDailyAreaPath()} fill="url(#dailyGradient)" className="transition-all duration-500" />
                )}

                {/* Main Curved Spline Line */}
                {maxDailyAmount > 0 && (
                  <path d={getDailyPath()} fill="none" stroke="#4F46E5" strokeWidth="3" strokeLinecap="round" className="transition-all duration-500" />
                )}

                {/* Interactivity elements */}
                {dailyRevenue.map((item, idx) => {
                  const x = 40 + idx * 70;
                  const y = 160 - (maxDailyAmount > 0 ? (item.amount / maxDailyAmount) * 120 : 0);
                  const isHovered = hoveredDailyIdx === idx;

                  return (
                    <g key={idx}>
                      {isHovered && (
                        <circle cx={x} cy={y} r={7} className="fill-primary/30 animate-pulse" />
                      )}
                      <circle cx={x} cy={y} r={isHovered ? 5.5 : 3.5} className={`${isHovered ? 'fill-primary stroke-white stroke-2' : 'fill-white stroke-primary stroke-2'} transition-all cursor-pointer`} />
                      <rect 
                        x={x - 25} 
                        y={10} 
                        width={50} 
                        height={160} 
                        className="fill-transparent cursor-pointer"
                        onMouseEnter={() => setHoveredDailyIdx(idx)}
                        onMouseLeave={() => setHoveredDailyIdx(null)}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Dynamic Tooltip on Hover */}
              <AnimatePresence>
                {hoveredDailyIdx !== null && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    style={{ left: `${30 + hoveredDailyIdx * 14.5}%` }}
                    className="absolute -top-10 -translate-x-1/2 bg-on-surface text-white text-[10px] font-bold py-2 px-3 rounded-xl shadow-lg whitespace-nowrap z-20 flex flex-col items-center"
                  >
                    <span className="opacity-70 font-semibold">{dailyRevenue[hoveredDailyIdx].date} ({dailyRevenue[hoveredDailyIdx].dateStr.split('-').slice(1).reverse().join('/')})</span>
                    <span className="mt-0.5 text-primary-container">{formatCurrency(dailyRevenue[hoveredDailyIdx].amount)}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            
            {/* X Axis Labels */}
            <div className="pl-12 flex justify-between pt-3 text-[10px] font-bold text-on-surface-variant/60 uppercase">
              {dailyRevenue.map((item, idx) => {
                const parts = item.dateStr.split('-');
                const label = parts.length === 3 ? `${parts[2]}/${parts[1]}` : '';
                return (
                  <div key={idx} className="flex flex-col items-center w-[50px]">
                    <span>{item.date}</span>
                    <span className="text-[8px] opacity-50 mt-0.5">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Monthly Curved Spline Chart */}
        <div className="bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 flex flex-col h-[460px] border border-outline-variant/10">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">Doanh thu năm {targetYear}</h2>
              <p className="text-xs text-on-surface-variant/70 mt-0.5">Biểu đồ miền cong tổng hợp doanh thu 12 tháng qua</p>
            </div>
            <span className="px-3 py-1 bg-purple-50 text-purple-600 text-[10px] font-bold uppercase tracking-wider rounded-lg">Cả năm</span>
          </div>

          <div className="flex-1 flex flex-col justify-end relative mt-2">
            <div className="absolute left-0 top-0 bottom-8 flex flex-col justify-between text-[10px] font-bold text-on-surface-variant/40 tracking-wider">
              <span>{formatShortCurrency(maxMonthlyAmount)}</span>
              <span>{formatShortCurrency(maxMonthlyAmount / 2)}</span>
              <span>0 VNĐ</span>
            </div>

            <div className="pl-12 h-full pb-8 border-b border-surface-container-low relative">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 480 180" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="monthlyGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal dotted gridlines */}
                <line x1="30" y1="20" x2="460" y2="20" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />
                <line x1="30" y1="90" x2="460" y2="90" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />
                <line x1="30" y1="160" x2="460" y2="160" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth="1" />

                {/* Shaded Area spline path */}
                {maxMonthlyAmount > 0 && (
                  <path d={getMonthlyAreaPath()} fill="url(#monthlyGradient)" className="transition-all duration-500" />
                )}

                {/* Main Curved Spline Line */}
                {maxMonthlyAmount > 0 && (
                  <path d={getMonthlyPath()} fill="none" stroke="#8B5CF6" strokeWidth="3" strokeLinecap="round" className="transition-all duration-500" />
                )}

                {/* Interactive dots and hover bounds */}
                {monthlyRevenue.map((item, idx) => {
                  const x = 30 + idx * 39;
                  const y = 160 - (maxMonthlyAmount > 0 ? (item.amount / maxMonthlyAmount) * 120 : 0);
                  const isHovered = hoveredMonthlyIdx === idx;

                  return (
                    <g key={idx}>
                      {isHovered && (
                        <circle cx={x} cy={y} r={7} className="fill-purple-500/30 animate-pulse" />
                      )}
                      <circle cx={x} cy={y} r={isHovered ? 5.5 : 3.5} className={`${isHovered ? 'fill-purple-600 stroke-white stroke-2' : 'fill-white stroke-purple-600 stroke-2'} transition-all cursor-pointer`} />
                      <rect 
                        x={x - 15} 
                        y={10} 
                        width={30} 
                        height={160} 
                        className="fill-transparent cursor-pointer"
                        onMouseEnter={() => setHoveredMonthlyIdx(idx)}
                        onMouseLeave={() => setHoveredMonthlyIdx(null)}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Dynamic Tooltip on Hover */}
              <AnimatePresence>
                {hoveredMonthlyIdx !== null && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    style={{ left: `${10 + hoveredMonthlyIdx * 8}%` }}
                    className="absolute -top-10 -translate-x-1/2 bg-on-surface text-white text-[10px] font-bold py-2 px-3 rounded-xl shadow-lg whitespace-nowrap z-20 flex flex-col items-center"
                  >
                    <span className="opacity-70 font-semibold">{monthlyRevenue[hoveredMonthlyIdx].month} / {targetYear}</span>
                    <span className="mt-0.5 text-purple-200">{formatCurrency(monthlyRevenue[hoveredMonthlyIdx].amount)}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* X Axis Labels */}
            <div className="pl-12 flex justify-between pt-3 text-[9px] font-bold text-on-surface-variant/60 uppercase">
              {monthlyRevenue.map((item, idx) => {
                const shortLabel = item.month.replace('Tháng ', 'T');
                return (
                  <span key={idx} className="w-[28px] text-center">{shortLabel}</span>
                );
              })}
            </div>
          </div>
        </div>

      </div>

      {/* Appointment Donut Distribution & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* SVG Donut Chart Widget */}
        <div className="lg:col-span-1 bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 border border-outline-variant/10 flex flex-col h-[420px] justify-between">
          <div>
            <h3 className="font-display font-bold text-lg text-on-surface">Tỷ lệ Lịch hẹn</h3>
            <p className="text-xs text-on-surface-variant/70 mt-0.5">Phân bổ chi tiết các trạng thái ca hẹn trong ngày</p>
          </div>

          <div className="flex justify-center items-center relative my-4">
            <svg width="180" height="180" viewBox="0 0 100 100" className="overflow-visible">
              {/* scheduled circle */}
              {totalApp > 0 && scheduledSize > 0 && (
                <circle cx="50" cy="50" r="30" fill="transparent" stroke="#4F46E5" strokeWidth="8" strokeDasharray={`${scheduledSize} ${C}`} strokeDashoffset={0} transform="rotate(-90 50 50)" className="transition-all duration-700" />
              )}
              {/* examining circle */}
              {totalApp > 0 && examiningSize > 0 && (
                <circle cx="50" cy="50" r="30" fill="transparent" stroke="#F59E0B" strokeWidth="8" strokeDasharray={`${examiningSize} ${C}`} strokeDashoffset={-scheduledSize} transform="rotate(-90 50 50)" className="transition-all duration-700" />
              )}
              {/* completed circle */}
              {totalApp > 0 && completedSize > 0 && (
                <circle cx="50" cy="50" r="30" fill="transparent" stroke="#10B981" strokeWidth="8" strokeDasharray={`${completedSize} ${C}`} strokeDashoffset={-(scheduledSize + examiningSize)} transform="rotate(-90 50 50)" className="transition-all duration-700" />
              )}
              
              {/* Centered Summary Text */}
              <text x="50" y="48" textAnchor="middle" className="font-display font-extrabold text-[12px] fill-on-surface">{totalApp}</text>
              <text x="50" y="58" textAnchor="middle" className="font-body text-[5px] font-bold fill-on-surface-variant/70 uppercase tracking-widest">Ca khám ngày</text>
            </svg>
          </div>

          {/* Legends */}
          <div className="grid grid-cols-3 gap-2 text-center pt-2">
            <div className="flex flex-col items-center">
              <span className="w-2.5 h-2.5 rounded-full bg-[#4F46E5] mb-1.5" />
              <span className="text-[10px] font-bold text-on-surface-variant/80">Đặt lịch</span>
              <span className="text-xs font-extrabold text-on-surface mt-0.5">{kpi.scheduled}</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] mb-1.5" />
              <span className="text-[10px] font-bold text-on-surface-variant/80">Đang khám</span>
              <span className="text-xs font-extrabold text-on-surface mt-0.5">{kpi.examining}</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] mb-1.5" />
              <span className="text-[10px] font-bold text-on-surface-variant/80">Đã xong</span>
              <span className="text-xs font-extrabold text-on-surface mt-0.5">{kpi.completed}</span>
            </div>
          </div>
        </div>

        {/* Live Patient Appointments Feed (Recent Activities) */}
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 border border-outline-variant/10 flex flex-col h-[420px]">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="font-display font-bold text-lg text-on-surface">Tiến trình khám chữa bệnh</h3>
              <p className="text-xs text-on-surface-variant/70 mt-0.5">Danh sách chi tiết các ca khám theo ngày được chọn</p>
            </div>
            <span className="px-3 py-1 bg-amber-50 text-amber-700 text-[10px] font-bold uppercase tracking-wider rounded-lg flex items-center gap-1">
              <Clock className="w-3 h-3 animate-spin text-amber-600" />
              Real-time
            </span>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar space-y-3.5 pr-1">
            {todaysAppointments.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-on-surface-variant/50 gap-2">
                <Users className="w-10 h-10 stroke-1" />
                <span className="font-body text-xs font-medium">Không ghi nhận lịch khám chữa bệnh phát sinh ngày này</span>
              </div>
            ) : (
              todaysAppointments.map((app, idx) => {
                const initials = app.patientName ? app.patientName.split(' ').pop()?.substring(0, 2).toUpperCase() : 'BN';
                const colors = [
                  'bg-indigo-50 text-primary border border-primary/20', 
                  'bg-amber-50 text-amber-700 border border-amber-200', 
                  'bg-emerald-50 text-emerald-700 border border-emerald-200', 
                  'bg-purple-50 text-purple-700 border border-purple-200'
                ];
                const color = colors[idx % colors.length];
                
                return (
                  <div key={idx} className="flex gap-4 items-center p-3.5 rounded-2xl bg-surface-container-lowest hover:bg-surface-container-low border border-outline-variant/5 hover:border-outline-variant/20 shadow-sm transition-all group">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${color}`}>
                      {initials}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-display font-bold text-sm text-on-surface truncate group-hover:text-primary transition-colors">{app.patientName}</p>
                        <ChevronRight className="w-3.5 h-3.5 text-on-surface-variant/30" />
                        <span className="font-body text-[10px] font-bold text-on-surface-variant truncate">{app.specialtyName || "Khám tổng quát"}</span>
                      </div>
                      <p className="font-body text-xs text-on-surface-variant/80 mt-1 truncate">Chỉ định: <span className="font-semibold text-on-surface">BS. {app.doctorName}</span> • Phòng {app.roomNumber || "Chưa xếp"}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className={`inline-block px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider ${
                        app.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' :
                        app.status === 'IN_PROGRESS' || app.status === 'CHECKED_IN' ? 'bg-amber-50 text-amber-600 border border-amber-200 animate-pulse' :
                        'bg-primary/5 text-primary border border-primary/10'
                      }`}>
                        {app.status === 'COMPLETED' ? 'Đã khám xong' :
                         app.status === 'IN_PROGRESS' ? 'Đang Khám' :
                         app.status === 'CHECKED_IN' ? 'Đang Chờ' : 'Đặt lịch hẹn'}
                      </span>
                      <p className="font-body text-[10px] text-on-surface-variant/60 mt-1.5 font-bold flex items-center justify-end gap-1">
                        <Clock className="w-3 h-3 text-on-surface-variant/40" />
                        {app.scheduleTime || "Chờ xếp ca"}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>

      {/* Info Warning Bar in Simulation Mode */}
      {isDemoMode && (
        <div className="bg-amber-50/50 border border-amber-200 rounded-[24px] p-5 flex gap-4 items-start shadow-sm">
          <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-display font-bold text-sm text-amber-800">Lưu ý về Dữ liệu hiển thị ngày {displaySelectedDate()}</h4>
            <p className="font-body text-xs text-amber-700/90 mt-1 leading-relaxed">
              Hệ thống hiện đang tải dữ liệu từ **Báo cáo mô phỏng** do cơ sở dữ liệu thực tế tại ngày được chọn chưa ghi nhận giao dịch thanh toán hoặc lịch hẹn nào phát sinh. 
              Các số liệu và đồ thị sẽ tự động kết chuyển thực tế ngay khi có phát sinh giao dịch mới tại phòng khám!
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboardPage;
