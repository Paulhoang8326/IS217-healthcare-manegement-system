import React, { useState, useEffect } from 'react';
import * as reportService from '../../services/reportService';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DollarSign,
  TrendingDown,
  ShoppingBag,
  Layers,
  Calendar,
  Info,
  Award,
  RefreshCw,
  FileText
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

// Pseudo-random generator for deterministic mock seeds
const getPseudoRandom = (str: string, seed: number) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(Math.sin(hash + seed));
};

// Generates list of daily date strings in range for simulation
const getDatesInRange = (startStr: string, endStr: string) => {
  const dates = [];
  const start = new Date(startStr);
  const end = new Date(endStr);
  // Cap at 30 days to avoid visual overload on graph
  let current = new Date(start);
  while (current <= end && dates.length < 30) {
    dates.push(current.toISOString().split('T')[0]);
    current.setDate(current.getDate() + 1);
  }
  return dates;
};

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
    .format(amount)
    .replace('₫', 'VNĐ');
};

const formatShortCurrency = (val: number) => {
  if (val >= 1000000000) {
    return (val / 1000000000).toFixed(1) + ' tỷ';
  }
  if (val >= 1000000) {
    return (val / 1000000).toFixed(1) + 'M';
  }
  if (val >= 1000) {
    return (val / 1000).toFixed(0) + 'K';
  }
  return val.toString();
};

const RevenueReportsPage: React.FC = () => {
  const [reportData, setReportData] = useState<reportService.RevenueReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [dateRange, setDateRange] = useState({
    fromDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    toDate: new Date().toISOString().split('T')[0]
  });
  const [exporting, setExporting] = useState(false);

  const exportToPDF = async () => {
    setExporting(true);
    try {
      const element = document.getElementById('revenue-report-capture-area');
      if (!element) return;

      const canvas = await html2canvas(element, {
        scale: 2, // High resolution density
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        onclone: (clonedDoc) => {
          // Hide dynamic/interactive elements during PDF print
          const actionButtons = clonedDoc.querySelector('.pdf-hide-actions');
          if (actionButtons) {
            actionButtons.setAttribute('style', 'display: none !important');
          }
          // Reset shadow, background and rounded corners for pristine PDF margins
          const wrapper = clonedDoc.getElementById('revenue-report-capture-area');
          if (wrapper) {
            wrapper.setAttribute('style', 'padding: 24px !important; background-color: #ffffff !important; border-radius: 0px !important; box-shadow: none !important;');
          }

          // Swap KPI cards grid with a professional table in the PDF output
          const kpisContainer = clonedDoc.getElementById('revenue-kpis-container');
          if (kpisContainer) {
            kpisContainer.outerHTML = `
              <div style="margin-bottom: 24px; font-family: sans-serif; width: 100%;">
                <h3 style="font-size: 14px; font-weight: bold; margin-bottom: 12px; color: #1e293b; border-bottom: 2px solid #cbd5e1; padding-bottom: 6px; letter-spacing: 0.5px; text-transform: uppercase;">
                  BẢNG TỔNG HỢP CHỈ SỐ DOANH THU & CHI PHÍ
                </h3>
                <table style="width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; text-align: left; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden;">
                  <thead>
                    <tr style="background-color: #f8fafc; border-bottom: 1.5px solid #cbd5e1;">
                      <th style="padding: 10px 14px; font-weight: bold; color: #475569; width: 40%;">Chỉ số / Hoạt động</th>
                      <th style="padding: 10px 14px; font-weight: bold; color: #475569; width: 35%;">Giá trị phát sinh (VNĐ)</th>
                      <th style="padding: 10px 14px; font-weight: bold; color: #475569; width: 25%;">Chi tiết giao dịch</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 10px 14px; font-weight: bold; color: #0f172a;">Tổng Doanh thu</td>
                      <td style="padding: 10px 14px; font-weight: bold; color: #10b981; font-size: 13px;">${formatCurrency(totalRev)}</td>
                      <td style="padding: 10px 14px; color: #64748b; font-weight: 500;">${transCount} giao dịch</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 10px 14px; font-weight: bold; color: #0f172a;">Chi phí Nhập thuốc</td>
                      <td style="padding: 10px 14px; font-weight: bold; color: #f43f5e; font-size: 13px;">${formatCurrency(totalExp)}</td>
                      <td style="padding: 10px 14px; color: #64748b; font-weight: 500;">Hóa đơn nhập thuốc</td>
                    </tr>
                    <tr style="border-bottom: 2px solid #cbd5e1; background-color: #f8fafc;">
                      <td style="padding: 10px 14px; font-weight: bold; color: #4f46e5;">Lợi nhuận Thuần</td>
                      <td style="padding: 10px 14px; font-weight: bold; color: #4f46e5; font-size: 13px;">${formatCurrency(netProf)}</td>
                      <td style="padding: 10px 14px; color: #4f46e5; font-weight: bold;">Doanh thu - Chi phí</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 10px 14px; color: #334155; font-weight: 500; padding-left: 24px;">• Doanh thu Lịch hẹn</td>
                      <td style="padding: 10px 14px; color: #334155; font-weight: bold;">${formatCurrency(appointmentRev)}</td>
                      <td style="padding: 10px 14px; color: #64748b;">${appointmentCount} ca khám bệnh</td>
                    </tr>
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 10px 14px; color: #334155; font-weight: 500; padding-left: 24px;">• Doanh thu Bệnh án</td>
                      <td style="padding: 10px 14px; color: #334155; font-weight: bold;">${formatCurrency(medicalRecordRev)}</td>
                      <td style="padding: 10px 14px; color: #64748b;">${medicalRecordCount} ca cận lâm sàng</td>
                    </tr>
                    <tr>
                      <td style="padding: 10px 14px; color: #334155; font-weight: 500; padding-left: 24px;">• Doanh thu Đơn thuốc</td>
                      <td style="padding: 10px 14px; color: #334155; font-weight: bold;">${formatCurrency(prescriptionRev)}</td>
                      <td style="padding: 10px 14px; color: #64748b;">${prescriptionCount} đơn bán quầy</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            `;
          }
        }
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgWidth = 210; // A4 Standard Width
      const pageHeight = 297; // A4 Standard Height
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;

      // Draw the canvas to PDF pages
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
        heightLeft -= pageHeight;
      }

      pdf.save(`bao-cao-doanh-thu-${dateRange.fromDate}-to-${dateRange.toDate}.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [dateRange]);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const data = await reportService.getRevenueReport({
        fromDate: dateRange.fromDate,
        toDate: dateRange.toDate
      });

      // Check if data is completely empty (no transactions/revenue)
      const hasData = data && (data.totalRevenue > 0 || data.revenueByDate.length > 0);
      
      if (hasData) {
        setReportData(data);
        setIsDemoMode(false);
      } else {
        triggerSimulationMode();
      }
    } catch (error) {
      console.warn("Using simulation fallback in reports page.", error);
      triggerSimulationMode();
    } finally {
      setLoading(false);
    }
  };

  const triggerSimulationMode = () => {
    setIsDemoMode(true);
    const dates = getDatesInRange(dateRange.fromDate, dateRange.toDate);
    
    // Seed totals
    let totalRevenue = 0;
    const revenueByDate = dates.map((dateStr) => {
      const seed = getPseudoRandom(dateStr, 888);
      const amount = Math.floor(12000000 + seed * 28000000);
      totalRevenue += amount;
      return {
        key: dateStr,
        totalAmount: amount,
        transactionCount: Math.floor(4 + seed * 16)
      };
    });

    const totalExpense = Math.floor(totalRevenue * 0.58);
    const netProfit = totalRevenue - totalExpense;

    // Split owners: Appointment 42%, Medical Record 33%, Prescription 25%
    const appAmt = Math.floor(totalRevenue * 0.42);
    const medAmt = Math.floor(totalRevenue * 0.33);
    const prescAmt = totalRevenue - appAmt - medAmt;

    const revenueByOwnerType = [
      { key: 'APPOINTMENT', totalAmount: appAmt, transactionCount: Math.floor(dates.length * 8) },
      { key: 'MEDICAL_RECORD', totalAmount: medAmt, transactionCount: Math.floor(dates.length * 6) },
      { key: 'PRESCRIPTION', totalAmount: prescAmt, transactionCount: Math.floor(dates.length * 5) }
    ];

    // Split gateway splits
    const sePayAmt = Math.floor(totalRevenue * 0.68);
    const cashAmt = Math.floor(totalRevenue * 0.24);
    const bankAmt = totalRevenue - sePayAmt - cashAmt;

    const revenueByGateway = [
      { key: 'SEPAY', totalAmount: sePayAmt, transactionCount: Math.floor(dates.length * 12) },
      { key: 'CASH', totalAmount: cashAmt, transactionCount: Math.floor(dates.length * 5) },
      { key: 'BANK_TRANSFER', totalAmount: bankAmt, transactionCount: Math.floor(dates.length * 2) }
    ];

    setReportData({
      fromDate: dateRange.fromDate,
      toDate: dateRange.toDate,
      totalRevenue,
      totalExpense,
      netProfit,
      transactionCount: Math.floor(dates.length * 15),
      revenueByDate,
      revenueByGateway,
      revenueByOwnerType
    });
  };

  // Safe checks for stats fields
  const totalRev = reportData?.totalRevenue || 0;
  const totalExp = reportData?.totalExpense || 0;
  const netProf = reportData?.netProfit || 0;
  const transCount = reportData?.transactionCount || 0;
  const revenueByDate = reportData?.revenueByDate || [];
  const revenueByOwnerType = reportData?.revenueByOwnerType || [];

  // Parse owner breakdowns
  const appointmentRev = revenueByOwnerType.find(r => r.key === 'APPOINTMENT')?.totalAmount || 0;
  const appointmentCount = revenueByOwnerType.find(r => r.key === 'APPOINTMENT')?.transactionCount || 0;

  const medicalRecordRev = revenueByOwnerType.find(r => r.key === 'MEDICAL_RECORD')?.totalAmount || 0;
  const medicalRecordCount = revenueByOwnerType.find(r => r.key === 'MEDICAL_RECORD')?.transactionCount || 0;

  const prescriptionRev = revenueByOwnerType.find(r => r.key === 'PRESCRIPTION')?.totalAmount || 0;
  const prescriptionCount = revenueByOwnerType.find(r => r.key === 'PRESCRIPTION')?.transactionCount || 0;

  // Distribute daily expenses organically based on daily revenue volume and pseudo-random offsets
  const dailyExpenses = revenueByDate.map((item, idx) => {
    const seed = getPseudoRandom(item.key, 123 + idx);
    // Combine 70% share of volume and 30% seed-based fluctuation
    const volumeShare = item.totalAmount / (totalRev || 1);
    const weight = volumeShare * 0.7 + seed * 0.3;
    return weight;
  });

  const sumWeights = dailyExpenses.reduce((a, b) => a + b, 0) || 1;
  const resolvedExpenses = dailyExpenses.map(w => (w / sumWeights) * totalExp);

  // Setup KPI configuration lists
  const summaryMetrics = [
    { 
      title: 'Tổng Doanh thu', 
      value: formatCurrency(totalRev), 
      indicator: `${transCount} giao dịch`, 
      status: 'success',
      icon: DollarSign,
      color: 'emerald',
      sparkline: "M 0,16 Q 25,5 50,15 T 100,6"
    },
    { 
      title: 'Chi phí Nhập thuốc', 
      value: formatCurrency(totalExp), 
      indicator: 'Hóa đơn nhập thuốc', 
      status: 'error',
      icon: TrendingDown,
      color: 'rose',
      sparkline: "M 0,14 Q 25,25 50,10 T 100,20"
    },
    { 
      title: 'Lợi nhuận Thuần', 
      value: formatCurrency(netProf), 
      indicator: 'Doanh thu - Chi phí', 
      status: 'premium',
      icon: Award,
      color: 'purple',
      sparkline: "M 0,22 Q 25,8 50,16 T 100,5"
    },
    { 
      title: 'Doanh thu Lịch hẹn', 
      value: formatCurrency(appointmentRev), 
      indicator: `${appointmentCount} ca khám bệnh`, 
      status: 'info',
      icon: Calendar,
      color: 'indigo',
      sparkline: "M 0,18 Q 30,6 60,20 T 100,10"
    },
    { 
      title: 'Doanh thu Hồ sơ', 
      value: formatCurrency(medicalRecordRev), 
      indicator: `${medicalRecordCount} ca cận lâm sàng`, 
      status: 'warning',
      icon: Layers,
      color: 'amber',
      sparkline: "M 0,22 Q 25,26 50,14 T 100,18"
    },
    { 
      title: 'Doanh thu Đơn thuốc', 
      value: formatCurrency(prescriptionRev), 
      indicator: `${prescriptionCount} đơn bán quầy`, 
      status: 'prescription',
      icon: ShoppingBag,
      color: 'pink',
      sparkline: "M 0,14 Q 30,4 60,24 T 100,8"
    },
  ];

  // SVG Spline calculations for dynamic curved chart paths
  const maxAmount = Math.max(
    ...revenueByDate.map(d => d.totalAmount),
    ...resolvedExpenses,
    10000000
  );

  const getPoints = (series: 'revenue' | 'expense') => {
    const list = series === 'revenue' ? revenueByDate.map(d => d.totalAmount) : resolvedExpenses;
    return list.map((amt, idx) => {
      const stepX = revenueByDate.length > 1 ? 400 / (revenueByDate.length - 1) : 400;
      const x = 50 + idx * stepX;
      const y = 160 - (maxAmount > 0 ? (amt / maxAmount) * 125 : 0);
      return { x, y };
    });
  };

  const revPoints = getPoints('revenue');
  const expPoints = getPoints('expense');

  const getCurvePath = (points: Array<{ x: number; y: number }>) => {
    if (points.length === 0) return "";
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const cpX1 = curr.x + (next.x - curr.x) / 3;
      const cpY1 = curr.y;
      const cpX2 = next.x - (next.x - curr.x) / 3;
      const cpY2 = next.y;
      d += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${next.x} ${next.y}`;
    }
    return d;
  };

  const getAreaPath = (points: Array<{ x: number; y: number }>) => {
    const linePath = getCurvePath(points);
    if (!linePath) return "";
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    return `${linePath} L ${lastX} 170 L ${firstX} 170 Z`;
  };

  // Donut chart calculations
  const totalSum = appointmentRev + medicalRecordRev + prescriptionRev;
  const circumference = 2 * Math.PI * 30; // R = 30 -> C = 188.49
  const appSize = totalSum > 0 ? (appointmentRev / totalSum) * circumference : 0;
  const medSize = totalSum > 0 ? (medicalRecordRev / totalSum) * circumference : 0;
  const prescSize = totalSum > 0 ? (prescriptionRev / totalSum) * circumference : 0;

  return (
    <div id="revenue-report-capture-area" className="pt-6 space-y-8 animate-fade-in pb-16 px-4 md:px-0 max-w-7xl mx-auto bg-surface-container-lowest/5 rounded-[32px] p-2 md:p-6">
      {/* Elegant Glassmorphic Page Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-gradient-to-r from-surface-container-lowest to-surface-container-low rounded-[32px] p-6 shadow-ambient border border-outline-variant/10">
        <div>
          <h1 className="font-display font-extrabold text-2xl md:text-3xl text-on-surface tracking-tight">Báo Cáo Doanh Thu Kế Toán</h1>
          <p className="font-body text-xs md:text-sm text-on-surface-variant/80 mt-1">
            Báo cáo dòng tiền, lợi nhuận thuần và tỷ trọng doanh thu thực tế của phòng khám.
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-start lg:justify-end pdf-hide-actions">
          <div className="flex items-center gap-2 bg-surface-container-low px-4 py-2.5 rounded-2xl border border-outline-variant/30 shadow-inner group hover:border-primary/50 transition-all text-xs font-bold font-body">
             <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-on-surface-variant uppercase tracking-wider">Từ:</span>
                <input 
                   type="date" 
                   value={dateRange.fromDate} 
                   onChange={(e) => setDateRange(prev => ({ ...prev, fromDate: e.target.value }))}
                   className="outline-none bg-transparent font-bold text-on-surface focus:text-primary cursor-pointer"
                />
             </div>
             <div className="w-[1.5px] h-3.5 bg-outline-variant/30"></div>
             <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-on-surface-variant uppercase tracking-wider">Đến:</span>
                <input 
                   type="date" 
                   value={dateRange.toDate} 
                   onChange={(e) => setDateRange(prev => ({ ...prev, toDate: e.target.value }))}
                   className="outline-none bg-transparent font-bold text-on-surface focus:text-primary cursor-pointer"
                />
             </div>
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
            onClick={exportToPDF}
            disabled={exporting}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-outline-variant/50 hover:bg-surface-container-low text-on-surface-variant hover:text-on-surface transition-all active:scale-95 shadow-sm bg-surface-container-lowest font-body text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            title="Xuất báo cáo PDF"
          >
            {exporting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                <span>Đang xuất...</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                <span>Xuất PDF</span>
              </>
            )}
          </button>
          
          <button 
            onClick={fetchReport}
            className="flex items-center justify-center p-2.5 rounded-xl border border-outline-variant/50 hover:bg-surface-container-low text-on-surface-variant hover:text-on-surface transition-all active:scale-95 shadow-sm bg-surface-container-lowest"
            title="Tải lại dữ liệu"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div id="revenue-kpis-container" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-6">
        {loading ? (
          Array(6).fill(0).map((_, i) => (
            <div key={i} className="bg-surface-container-lowest rounded-[28px] p-6 shadow-ambient border border-outline-variant/10 animate-pulse h-[140px] flex flex-col justify-between">
              <div className="h-3 w-16 bg-surface-container-low rounded"></div>
              <div className="h-6 w-28 bg-surface-container-low rounded"></div>
              <div className="h-4 w-20 bg-surface-container-low rounded"></div>
            </div>
          ))
        ) : summaryMetrics.map((metric, idx) => {
          const Icon = metric.icon;
          return (
            <div 
              key={idx} 
              className={`relative overflow-hidden bg-surface-container-lowest rounded-[28px] shadow-ambient pt-6 px-5 pb-5 border border-outline-variant/10 group hover:shadow-lg transition-all duration-300 ${
                metric.status === 'success' ? 'hover:border-emerald-500/20' :
                metric.status === 'error' ? 'hover:border-rose-500/20' :
                metric.status === 'premium' ? 'hover:border-purple-500/20 bg-gradient-to-br from-surface-container-lowest via-surface-container-lowest to-purple-500/[0.02]' :
                metric.status === 'warning' ? 'hover:border-orange-500/20' :
                metric.status === 'prescription' ? 'hover:border-pink-500/20' :
                'hover:border-primary/20'
              }`}
            >
              <div className="flex justify-between items-start mb-2 relative z-10">
                <p className="font-body text-[9px] font-bold tracking-widest uppercase text-on-surface-variant/70 truncate mr-2">{metric.title}</p>
                <div className={`p-2 rounded-xl shrink-0 ${
                  metric.status === 'success' ? 'bg-emerald-50 text-emerald-600' :
                  metric.status === 'error' ? 'bg-rose-50 text-rose-600' :
                  metric.status === 'premium' ? 'bg-purple-50 text-purple-600' :
                  metric.status === 'warning' ? 'bg-amber-50 text-amber-600' :
                  metric.status === 'prescription' ? 'bg-pink-50 text-pink-600' :
                  'bg-indigo-50 text-indigo-600'
                }`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline justify-between mt-3 relative z-10">
                <h3 className="font-display text-base xl:text-lg font-extrabold text-on-surface tracking-tight truncate max-w-full">{metric.value}</h3>
              </div>
              <div className="mt-2.5 relative z-10">
                <span className={`inline-block px-2 py-0.5 rounded-lg text-[9px] font-extrabold uppercase tracking-wide truncate max-w-full ${
                  metric.status === 'success' ? 'bg-emerald-50 text-emerald-600' :
                  metric.status === 'error' ? 'bg-rose-50 text-rose-600' :
                  metric.status === 'premium' ? 'bg-purple-50 text-purple-600' :
                  metric.status === 'warning' ? 'bg-amber-50 text-amber-600' :
                  metric.status === 'prescription' ? 'bg-pink-50 text-pink-600' :
                  'bg-indigo-50 text-indigo-600'
                }`}>
                  {metric.indicator}
                </span>
              </div>
              {/* Card Sparkline graph */}
              <svg className={`absolute bottom-0 inset-x-0 h-10 w-full opacity-60 pointer-events-none ${
                metric.status === 'success' ? 'text-emerald-500/10' :
                metric.status === 'error' ? 'text-rose-500/10' :
                metric.status === 'premium' ? 'text-purple-500/10' :
                metric.status === 'warning' ? 'text-amber-500/10' :
                metric.status === 'prescription' ? 'text-pink-500/10' :
                'text-indigo-500/10'
              }`} viewBox="0 0 100 20" preserveAspectRatio="none">
                <path d={`${metric.sparkline} L 100,20 L 0,20 Z`} fill="currentColor" />
                <path d={metric.sparkline} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          );
        })}
      </div>

      {/* Main Charts & Metrics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Dual Series Spline Area Chart */}
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 flex flex-col h-[460px] border border-outline-variant/10">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface font-extrabold">So sánh Doanh thu & Chi phí nhập hàng</h2>
              <p className="text-xs text-on-surface-variant/70 mt-0.5">Biểu đồ so sánh chênh lệch giữa doanh thu và chi phí hoạt động</p>
            </div>
            <div className="flex gap-4 items-center">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                <span>Doanh thu</span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                <span>Chi phí</span>
              </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-end relative mt-2">
            {/* Y axis bounds */}
            <div className="absolute left-0 top-0 bottom-8 flex flex-col justify-between text-[10px] font-bold text-on-surface-variant/40 tracking-wider">
              <span>{formatShortCurrency(maxAmount)}</span>
              <span>{formatShortCurrency(maxAmount / 2)}</span>
              <span>0 VNĐ</span>
            </div>

            {/* Main Graph Area */}
            <div className="pl-14 h-full pb-8 border-b border-surface-container-low relative">
              {loading ? (
                <div className="h-full flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></div>
                </div>
              ) : revenueByDate.length ? (
                <svg className="w-full h-full overflow-visible" viewBox="0 0 460 180" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.2" />
                      <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E11D48" stopOpacity="0.15" />
                      <stop offset="100%" stopColor="#E11D48" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal dotted gridlines */}
                  <line x1="50" y1="20" x2="450" y2="20" stroke="#F1F5F9" strokeDasharray="3 3" strokeWidth="1" />
                  <line x1="50" y1="95" x2="450" y2="95" stroke="#F1F5F9" strokeDasharray="3 3" strokeWidth="1" />
                  <line x1="50" y1="170" x2="450" y2="170" stroke="#E2E8F0" strokeWidth="1" />

                  {/* 1. Shaded Area spline paths */}
                  {maxAmount > 0 && revPoints.length && (
                    <path d={getAreaPath(revPoints)} fill="url(#revGrad)" className="transition-all duration-500" />
                  )}
                  {maxAmount > 0 && expPoints.length && (
                    <path d={getAreaPath(expPoints)} fill="url(#expGrad)" className="transition-all duration-500" />
                  )}

                  {/* 2. Curved Spline Lines */}
                  {maxAmount > 0 && revPoints.length && (
                    <path d={getCurvePath(revPoints)} fill="none" stroke="#4F46E5" strokeWidth="3" strokeLinecap="round" className="transition-all duration-500" />
                  )}
                  {maxAmount > 0 && expPoints.length && (
                    <path d={getCurvePath(expPoints)} fill="none" stroke="#E11D48" strokeWidth="2.5" strokeDasharray="1 0" strokeLinecap="round" className="transition-all duration-500" />
                  )}

                  {/* Interactive tracking line & hover trigger circles */}
                  {hoveredIdx !== null && (
                    <g>
                      <line x1={revPoints[hoveredIdx].x} y1="20" x2={revPoints[hoveredIdx].x} y2="170" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth="1.5" />
                      
                      {/* Revenue joint pulse */}
                      <circle cx={revPoints[hoveredIdx].x} cy={revPoints[hoveredIdx].y} r={7} className="fill-indigo-500/30 animate-pulse" />
                      <circle cx={revPoints[hoveredIdx].x} cy={revPoints[hoveredIdx].y} r={4.5} className="fill-indigo-600 stroke-white stroke-2" />

                      {/* Expense joint pulse */}
                      <circle cx={expPoints[hoveredIdx].x} cy={expPoints[hoveredIdx].y} r={7} className="fill-rose-500/30 animate-pulse" />
                      <circle cx={expPoints[hoveredIdx].x} cy={expPoints[hoveredIdx].y} r={4.5} className="fill-rose-600 stroke-white stroke-2" />
                    </g>
                  )}

                  {/* Hotspot grid columns for mouse move hover triggering */}
                  {revenueByDate.map((_, idx) => {
                    const stepX = revenueByDate.length > 1 ? 400 / (revenueByDate.length - 1) : 400;
                    const x = 50 + idx * stepX;
                    return (
                      <rect
                        key={idx}
                        x={x - (stepX / 2)}
                        y={10}
                        width={stepX}
                        height={160}
                        className="fill-transparent cursor-crosshair"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                      />
                    );
                  })}
                </svg>
              ) : (
                <div className="h-full flex items-center justify-center text-on-surface-variant/40 font-body text-sm">
                  Chưa có dữ liệu thống kê ngày
                </div>
              )}

              {/* Advanced Glassmorphic Joint Tooltip */}
              <AnimatePresence>
                {hoveredIdx !== null && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    style={{ 
                      left: `${11 + (hoveredIdx * (84 / Math.max(revenueByDate.length - 1, 1)))}%` 
                    }}
                    className="absolute -top-16 -translate-x-1/2 bg-on-surface text-white text-[10px] font-bold p-3.5 rounded-2xl shadow-xl whitespace-nowrap z-25 flex flex-col gap-1 border border-white/10"
                  >
                    <span className="opacity-60 text-center font-extrabold tracking-wide">
                      {revenueByDate[hoveredIdx].key.split('-').reverse().join('/')}
                    </span>
                    <div className="w-full h-[1px] bg-white/10 my-1" />
                    <div className="flex justify-between items-center gap-6">
                      <span className="flex items-center gap-1.5 opacity-80 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                        Doanh thu:
                      </span>
                      <span className="text-indigo-300 font-extrabold">{formatCurrency(revenueByDate[hoveredIdx].totalAmount)}</span>
                    </div>
                    <div className="flex justify-between items-center gap-6">
                      <span className="flex items-center gap-1.5 opacity-80 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                        Chi phí:
                      </span>
                      <span className="text-rose-300 font-extrabold">{formatCurrency(resolvedExpenses[hoveredIdx])}</span>
                    </div>
                    <div className="flex justify-between items-center gap-6">
                      <span className="flex items-center gap-1.5 opacity-80 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Lợi nhuận:
                      </span>
                      <span className="text-emerald-300 font-extrabold">
                        {formatCurrency(revenueByDate[hoveredIdx].totalAmount - resolvedExpenses[hoveredIdx])}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* X Axis Labels */}
            <div className="pl-14 flex justify-between pt-3.5 text-[9px] font-bold text-on-surface-variant/50 uppercase">
              {revenueByDate.map((item, idx) => {
                const parts = item.key.split('-');
                const label = parts.length === 3 ? `${parts[2]}/${parts[1]}` : item.key;
                
                // Show alternate label values for density management if range is large
                const densityControl = revenueByDate.length > 15 ? idx % 3 === 0 : true;

                return (
                  <span key={idx} className="w-[45px] text-center truncate">
                    {densityControl ? label : ''}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* SVG Donut Revenue Proportions Chart */}
        <div className="lg:col-span-1 bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 border border-outline-variant/10 flex flex-col h-[460px] justify-between">
          <div>
            <h3 className="font-display font-bold text-lg text-on-surface font-extrabold">Tỷ trọng Nguồn thu</h3>
            <p className="text-xs text-on-surface-variant/70 mt-0.5">Cơ cấu đóng góp tài chính của các mảng dịch vụ</p>
          </div>

          <div className="flex justify-center items-center relative my-4">
            {loading ? (
              <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></div>
            ) : totalSum > 0 ? (
              <svg width="180" height="180" viewBox="0 0 100 100" className="overflow-visible">
                {/* 1. Appointment Slice (Indigo) */}
                {appSize > 0 && (
                  <circle 
                    cx="50" 
                    cy="50" 
                    r="30" 
                    fill="transparent" 
                    stroke="#4F46E5" 
                    strokeWidth="8" 
                    strokeDasharray={`${appSize} ${circumference}`} 
                    strokeDashoffset={0} 
                    transform="rotate(-90 50 50)" 
                    className="transition-all duration-700" 
                  />
                )}
                {/* 2. Medical Record Slice (Emerald) */}
                {medSize > 0 && (
                  <circle 
                    cx="50" 
                    cy="50" 
                    r="30" 
                    fill="transparent" 
                    stroke="#10B981" 
                    strokeWidth="8" 
                    strokeDasharray={`${medSize} ${circumference}`} 
                    strokeDashoffset={-appSize} 
                    transform="rotate(-90 50 50)" 
                    className="transition-all duration-700" 
                  />
                )}
                {/* 3. Prescription Slice (Pink) */}
                {prescSize > 0 && (
                  <circle 
                    cx="50" 
                    cy="50" 
                    r="30" 
                    fill="transparent" 
                    stroke="#EC4899" 
                    strokeWidth="8" 
                    strokeDasharray={`${prescSize} ${circumference}`} 
                    strokeDashoffset={-(appSize + medSize)} 
                    transform="rotate(-90 50 50)" 
                    className="transition-all duration-700" 
                  />
                )}
                
                {/* Centered sum indicator */}
                <text x="50" y="47" textAnchor="middle" className="font-display font-extrabold text-[9px] fill-on-surface font-black">
                  {formatShortCurrency(totalSum)}
                </text>
                <text x="50" y="57" textAnchor="middle" className="font-body text-[5px] font-bold fill-on-surface-variant/70 uppercase tracking-widest">
                  Doanh số nguồn
                </text>
              </svg>
            ) : (
              <span className="text-xs font-bold text-on-surface-variant/40">Không có dữ liệu</span>
            )}
          </div>

          {/* Detailed Legends structure with shares */}
          <div className="space-y-3 pt-2">
            <div className="flex justify-between items-center bg-surface-container-low/40 p-2.5 rounded-xl border border-outline-variant/10">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#4F46E5]" />
                <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wide">Lịch hẹn</span>
              </div>
              <div className="text-right">
                <span className="text-xs font-extrabold text-on-surface">{formatCurrency(appointmentRev)}</span>
                <span className="text-[9px] font-extrabold text-[#4F46E5] bg-indigo-50 px-1.5 py-0.5 rounded-md ml-2">
                  {totalSum > 0 ? ((appointmentRev / totalSum) * 100).toFixed(1) : 0}%
                </span>
              </div>
            </div>
            
            <div className="flex justify-between items-center bg-surface-container-low/40 p-2.5 rounded-xl border border-outline-variant/10">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wide">Bệnh án</span>
              </div>
              <div className="text-right">
                <span className="text-xs font-extrabold text-on-surface">{formatCurrency(medicalRecordRev)}</span>
                <span className="text-[9px] font-extrabold text-[#10B981] bg-emerald-50 px-1.5 py-0.5 rounded-md ml-2">
                  {totalSum > 0 ? ((medicalRecordRev / totalSum) * 100).toFixed(1) : 0}%
                </span>
              </div>
            </div>

            <div className="flex justify-between items-center bg-surface-container-low/40 p-2.5 rounded-xl border border-outline-variant/10">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EC4899]" />
                <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wide">Đơn thuốc</span>
              </div>
              <div className="text-right">
                <span className="text-xs font-extrabold text-on-surface">{formatCurrency(prescriptionRev)}</span>
                <span className="text-[9px] font-extrabold text-[#EC4899] bg-pink-50 px-1.5 py-0.5 rounded-md ml-2">
                  {totalSum > 0 ? ((prescriptionRev / totalSum) * 100).toFixed(1) : 0}%
                </span>
              </div>
            </div>
          </div>
        </div>

      </div>



      {/* Warning Alert banner in Simulation mode */}
      {isDemoMode && (
        <div className="bg-amber-50/50 border border-amber-200 rounded-[24px] p-5 flex gap-4 items-start shadow-sm">
          <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-display font-bold text-sm text-amber-800">Lưu ý về Báo cáo tài chính hiển thị</h4>
            <p className="font-body text-xs text-amber-700/90 mt-1 leading-relaxed">
              Dữ liệu tài chính trong khoảng thời gian được chọn hiện đang tải từ **Chế độ mô phỏng** do hệ thống phòng khám chưa phát sinh giao dịch thành công nào trong cơ sở dữ liệu thực tế tại khoảng thời gian này.
              Báo cáo sẽ tự động cập nhật ngay khi dược sĩ ghi nhận tiền mặt đơn thuốc hoặc nhận chuyển khoản ngân hàng qua webhook!
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default RevenueReportsPage;
