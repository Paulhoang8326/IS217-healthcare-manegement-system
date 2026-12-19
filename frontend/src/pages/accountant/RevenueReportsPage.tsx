import React, { useState, useEffect } from 'react';
import * as reportService from '../../services/reportService';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DollarSign,
  TrendingDown,
  ShoppingBag,
  Layers,
  Calendar,
  AlertCircle,
  Award,
  RefreshCw,
  FileText
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';

const formatLocalDate = (date: Date) => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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
  const [error, setError] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [dateRange, setDateRange] = useState(() => {
    const now = new Date();
    return {
      fromDate: formatLocalDate(new Date(now.getFullYear(), now.getMonth(), 1)),
      toDate: formatLocalDate(now)
    };
  });
  const [exporting, setExporting] = useState(false);

  const exportToPDF = async () => {
    setExporting(true);
    try {
      const element = document.getElementById('revenue-report-capture-area');
      if (!element) return;

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        onclone: (clonedDoc) => {
          const actionButtons = clonedDoc.querySelector('.pdf-hide-actions');
          if (actionButtons) {
            actionButtons.setAttribute('style', 'display: none !important');
          }
          const wrapper = clonedDoc.getElementById('revenue-report-capture-area');
          if (wrapper) {
            wrapper.setAttribute('style', 'padding: 24px !important; background-color: #ffffff !important; border-radius: 0px !important; box-shadow: none !important;');
          }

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
      const imgWidth = 210;
      const pageHeight = 297;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
        heightLeft -= pageHeight;
      }

      pdf.save(`bao-cao-doanh-thu-${dateRange.fromDate}-to-${dateRange.toDate}.pdf`);
    } catch (err) {
      console.error('Error generating PDF:', err);
      toast.error('Không thể xuất báo cáo PDF');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [dateRange]);

  const fetchReport = async () => {
    setLoading(true);
    setError(null);
    setHoveredIdx(null);
    try {
      const data = await reportService.getRevenueReport({
        fromDate: dateRange.fromDate,
        toDate: dateRange.toDate
      });
      setReportData(data);
    } catch (err: any) {
      const message = err?.message || 'Không thể tải báo cáo doanh thu';
      setReportData(null);
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const totalRev = Number(reportData?.totalRevenue ?? 0);
  const totalExp = Number(reportData?.totalExpense ?? 0);
  const netProf = Number(reportData?.netProfit ?? 0);
  const transCount = Number(reportData?.transactionCount ?? 0);
  const revenueByDate = reportData?.revenueByDate ?? [];
  const revenueByOwnerType = reportData?.revenueByOwnerType ?? [];

  const appointmentRev = Number(revenueByOwnerType.find(r => r.key === 'APPOINTMENT')?.totalAmount ?? 0);
  const appointmentCount = Number(revenueByOwnerType.find(r => r.key === 'APPOINTMENT')?.transactionCount ?? 0);

  const medicalRecordRev = Number(revenueByOwnerType.find(r => r.key === 'MEDICAL_RECORD')?.totalAmount ?? 0);
  const medicalRecordCount = Number(revenueByOwnerType.find(r => r.key === 'MEDICAL_RECORD')?.transactionCount ?? 0);

  const prescriptionRev = Number(revenueByOwnerType.find(r => r.key === 'PRESCRIPTION')?.totalAmount ?? 0);
  const prescriptionCount = Number(revenueByOwnerType.find(r => r.key === 'PRESCRIPTION')?.transactionCount ?? 0);

  const summaryMetrics = [
    {
      title: 'Tổng Doanh thu',
      value: formatCurrency(totalRev),
      indicator: `${transCount} giao dịch`,
      status: 'success',
      icon: DollarSign,
      sparkline: 'M 0,16 Q 25,5 50,15 T 100,6'
    },
    {
      title: 'Chi phí Nhập thuốc',
      value: formatCurrency(totalExp),
      indicator: 'Hóa đơn nhập thuốc',
      status: 'error',
      icon: TrendingDown,
      sparkline: 'M 0,14 Q 25,25 50,10 T 100,20'
    },
    {
      title: 'Lợi nhuận Thuần',
      value: formatCurrency(netProf),
      indicator: 'Doanh thu - Chi phí',
      status: 'premium',
      icon: Award,
      sparkline: 'M 0,22 Q 25,8 50,16 T 100,5'
    },
    {
      title: 'Doanh thu Lịch hẹn',
      value: formatCurrency(appointmentRev),
      indicator: `${appointmentCount} ca khám bệnh`,
      status: 'info',
      icon: Calendar,
      sparkline: 'M 0,18 Q 30,6 60,20 T 100,10'
    },
    {
      title: 'Doanh thu Hồ sơ',
      value: formatCurrency(medicalRecordRev),
      indicator: `${medicalRecordCount} ca cận lâm sàng`,
      status: 'warning',
      icon: Layers,
      sparkline: 'M 0,22 Q 25,26 50,14 T 100,18'
    },
    {
      title: 'Doanh thu Đơn thuốc',
      value: formatCurrency(prescriptionRev),
      indicator: `${prescriptionCount} đơn bán quầy`,
      status: 'prescription',
      icon: ShoppingBag,
      sparkline: 'M 0,14 Q 30,4 60,24 T 100,8'
    },
  ];

  const maxAmount = revenueByDate.length > 0
    ? Math.max(...revenueByDate.map(d => Number(d.totalAmount ?? 0)), 1)
    : 0;

  const revPoints = revenueByDate.map((item, idx) => {
    const amt = Number(item.totalAmount ?? 0);
    const x = revenueByDate.length > 1
      ? 50 + idx * (400 / (revenueByDate.length - 1))
      : 250;
    const y = 160 - (maxAmount > 0 ? (amt / maxAmount) * 125 : 0);
    return { x, y };
  });

  const getCurvePath = (points: Array<{ x: number; y: number }>) => {
    if (points.length === 0) return '';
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
    if (points.length < 2) return '';
    const linePath = getCurvePath(points);
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    return `${linePath} L ${lastX} 170 L ${firstX} 170 Z`;
  };

  const totalSum = appointmentRev + medicalRecordRev + prescriptionRev;
  const circumference = 2 * Math.PI * 30;
  const appSize = totalSum > 0 ? (appointmentRev / totalSum) * circumference : 0;
  const medSize = totalSum > 0 ? (medicalRecordRev / totalSum) * circumference : 0;
  const prescSize = totalSum > 0 ? (prescriptionRev / totalSum) * circumference : 0;

  return (
    <div id="revenue-report-capture-area" className="pt-6 space-y-8 animate-fade-in pb-16 px-4 md:px-0 max-w-7xl mx-auto bg-surface-container-lowest/5 rounded-[32px] p-2 md:p-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-gradient-to-r from-surface-container-lowest to-surface-container-low rounded-[32px] p-6 shadow-ambient border border-outline-variant/10">
        <div>
          <h1 className="font-display font-extrabold text-2xl md:text-3xl text-on-surface tracking-tight">Báo Cáo Doanh Thu Kế Toán</h1>
          <p className="font-body text-xs md:text-sm text-on-surface-variant/80 mt-1">
            Báo cáo dòng tiền, lợi nhuận thuần và tỷ trọng doanh thu của phòng khám.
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

          <button
            onClick={exportToPDF}
            disabled={exporting || loading || !!error || !reportData}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-outline-variant/50 hover:bg-surface-container-low text-on-surface-variant hover:text-on-surface transition-all active:scale-95 shadow-sm bg-surface-container-lowest font-body text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            title="Xuất báo cáo PDF"
          >
            {exporting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></div>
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

      {error && !loading ? (
        <div className="bg-rose-50 border border-rose-200 rounded-[28px] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-rose-100 text-rose-600 shrink-0">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-rose-900">Không thể tải dữ liệu báo cáo</h2>
              <p className="font-body text-sm text-rose-700 mt-1">{error}</p>
            </div>
          </div>
          <button
            onClick={fetchReport}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Thử lại</span>
          </button>
        </div>
      ) : (
        <>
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

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 flex flex-col h-[460px] border border-outline-variant/10">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-on-surface">Biểu đồ Doanh thu theo ngày</h2>
                  <p className="text-xs text-on-surface-variant/70 mt-0.5">Tổng hợp các giao dịch thanh toán thành công theo ngày</p>
                </div>
                <div className="flex gap-4 items-center">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                    <span>Doanh thu</span>
                  </div>
                </div>
              </div>

              <div className="flex-1 flex flex-col justify-end relative mt-2">
                <div className="absolute left-0 top-0 bottom-8 flex flex-col justify-between text-[10px] font-bold text-on-surface-variant/40 tracking-wider">
                  <span>{maxAmount > 0 ? formatShortCurrency(maxAmount) : '0 VNĐ'}</span>
                  <span>{maxAmount > 0 ? formatShortCurrency(maxAmount / 2) : '0 VNĐ'}</span>
                  <span>0 VNĐ</span>
                </div>

                <div className="pl-14 h-full pb-8 border-b border-surface-container-low relative">
                  {loading ? (
                    <div className="h-full flex items-center justify-center">
                      <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></div>
                    </div>
                  ) : revenueByDate.length > 0 ? (
                    <svg className="w-full h-full overflow-visible" viewBox="0 0 460 180" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.2" />
                          <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>

                      <line x1="50" y1="20" x2="450" y2="20" stroke="#F1F5F9" strokeDasharray="3 3" strokeWidth="1" />
                      <line x1="50" y1="95" x2="450" y2="95" stroke="#F1F5F9" strokeDasharray="3 3" strokeWidth="1" />
                      <line x1="50" y1="170" x2="450" y2="170" stroke="#E2E8F0" strokeWidth="1" />

                      {revPoints.length > 1 && (
                        <>
                          <path d={getAreaPath(revPoints)} fill="url(#revGrad)" className="transition-all duration-500" />
                          <path d={getCurvePath(revPoints)} fill="none" stroke="#4F46E5" strokeWidth="3" strokeLinecap="round" className="transition-all duration-500" />
                        </>
                      )}

                      {revPoints.map((pt, idx) => (
                        <circle
                          key={`dot-${idx}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={revPoints.length === 1 ? 5.5 : 3.5}
                          className="fill-indigo-600 stroke-white stroke-2"
                        />
                      ))}

                      {hoveredIdx !== null && revPoints[hoveredIdx] && (
                        <g>
                          <line x1={revPoints[hoveredIdx].x} y1="20" x2={revPoints[hoveredIdx].x} y2="170" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth="1.5" />
                          <circle cx={revPoints[hoveredIdx].x} cy={revPoints[hoveredIdx].y} r={7} className="fill-indigo-500/30 animate-pulse" />
                          <circle cx={revPoints[hoveredIdx].x} cy={revPoints[hoveredIdx].y} r={4.5} className="fill-indigo-600 stroke-white stroke-2" />
                        </g>
                      )}

                      {revenueByDate.map((_, idx) => {
                        const stepX = revenueByDate.length > 1 ? 400 / (revenueByDate.length - 1) : 120;
                        const x = revPoints[idx].x;
                        return (
                          <rect
                            key={idx}
                            x={x - stepX / 2}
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
                    <div className="h-full flex flex-col items-center justify-center text-on-surface-variant/50 font-body text-sm gap-1">
                      <span className="font-semibold">Chưa có giao dịch trong khoảng thời gian này</span>
                      <span className="text-xs text-on-surface-variant/40">Thử chọn khoảng ngày khác để xem thống kê</span>
                    </div>
                  )}

                  <AnimatePresence>
                    {hoveredIdx !== null && revenueByDate[hoveredIdx] && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        style={{
                          left: revenueByDate.length > 1
                            ? `${11 + hoveredIdx * (84 / (revenueByDate.length - 1))}%`
                            : '54%'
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
                          <span className="text-indigo-300 font-extrabold">{formatCurrency(Number(revenueByDate[hoveredIdx].totalAmount ?? 0))}</span>
                        </div>
                        <div className="flex justify-between items-center gap-6">
                          <span className="flex items-center gap-1.5 opacity-80 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Số giao dịch:
                          </span>
                          <span className="text-emerald-300 font-extrabold">{revenueByDate[hoveredIdx].transactionCount}</span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className={`pl-14 flex ${revenueByDate.length === 1 ? 'justify-center' : 'justify-between'} pt-3.5 text-[9px] font-bold text-on-surface-variant/50 uppercase`}>
                  {revenueByDate.map((item, idx) => {
                    const parts = item.key.split('-');
                    const label = parts.length === 3 ? `${parts[2]}/${parts[1]}` : item.key;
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

            <div className="lg:col-span-1 bg-surface-container-lowest rounded-[32px] shadow-ambient p-8 border border-outline-variant/10 flex flex-col h-[460px] justify-between">
              <div>
                <h3 className="font-display text-lg text-on-surface font-extrabold">Tỷ trọng Nguồn thu</h3>
                <p className="text-xs text-on-surface-variant/70 mt-0.5">Cơ cấu đóng góp tài chính của các mảng dịch vụ</p>
              </div>

              <div className="flex justify-center items-center relative my-4">
                {loading ? (
                  <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></div>
                ) : totalSum > 0 ? (
                  <svg width="180" height="180" viewBox="0 0 100 100" className="overflow-visible">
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

                    <text x="50" y="47" textAnchor="middle" className="font-display text-[9px] fill-on-surface font-black">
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
        </>
      )}
    </div>
  );
};

export default RevenueReportsPage;
