import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getMyAccount } from '../../services/accountService';
import { useNotification } from './NotificationContext';
import type { NotificationItem } from './NotificationContext';

interface HeaderProps {
  onMenuClick?: () => void;
}

const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [user, setUser] = useState<any>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  
  // Custom hook for notifications
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearAll } = useNotification();

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const userData = await getMyAccount();
        setUser(userData);
      } catch (error) {
        console.error('Error fetching user for header:', error);
      }
    };
    fetchUser();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getPageTitle = () => {
    const pathname = location.pathname;
    if (pathname.includes('/dashboard')) return 'Tổng quan';
    if (pathname.includes('/staff')) return 'Quản lý Nhân sự';
    if (pathname.includes('/patients')) return 'Tiếp nhận bệnh nhân';
    if (pathname.includes('/doctor/appointments')) return 'Tiếp nhận khám bệnh';
    if (pathname.includes('/profile')) return 'Hồ sơ cá nhân';
    if (pathname.includes('/permissions')) return 'Phân quyền';
    if (pathname.includes('/patient/medical-records')) return 'Hồ sơ y tế của tôi';
    if (pathname.includes('/patient/payments')) return 'Thanh toán của tôi';
    if (pathname.includes('/patient/payment')) return 'Thanh toán hóa đơn VietQR';
    if (pathname.includes('/patient/appointments')) return 'Lịch hẹn của tôi';
    if (pathname.includes('/patient/lab-tests')) return 'Dịch vụ & Xét nghiệm';
    if (pathname.includes('/patient/prescriptions')) return 'Đơn thuốc của tôi';
    if (pathname === '/appointments') return 'Đăng ký khám bệnh';
    if (pathname === '/medical-services') return 'Yêu cầu Dịch vụ y tế';
    if (pathname.includes('/medical-service-results-entry')) return 'Nhập kết quả Dịch vụ';
    return 'Hệ thống';
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    navigate('/login');
  };

  const getRoleNameInVietnamese = (roleName: string) => {
    if (!roleName) return 'Hệ thống';
    const cleanRole = roleName.replace('ROLE_', '');
    switch (cleanRole) {
      case 'PATIENT':
        return 'Bệnh nhân';
      case 'DOCTOR':
        return 'Bác sĩ';
      case 'RECEPTIONIST':
        return 'Lễ tân';
      case 'ADMIN':
        return 'Quản trị viên';
      case 'ACCOUNTANT':
        return 'Kế toán';
      case 'PHARMACIST':
        return 'Dược sĩ';
      case 'TECHNICIAN':
        return 'Kỹ thuật viên';
      default:
        return cleanRole;
    }
  };

  const getInitials = (name: string) => {
    if (!name) return 'U';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
  };

  const formatTimeAgo = (date: Date) => {
    const seconds = Math.floor((new Date().getTime() - new Date(date).getTime()) / 1000);
    if (seconds < 60) return "Vừa xong";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} phút trước`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} giờ trước`;
    const days = Math.floor(hours / 24);
    return `${days} ngày trước`;
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'APPOINTMENT':
        return <div className="p-2.5 bg-blue-50/80 text-blue-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg></div>;
      case 'MEDICAL_RECORD':
        return <div className="p-2.5 bg-purple-50/80 text-purple-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg></div>;
      case 'LAB_TEST':
        return <div className="p-2.5 bg-pink-50/80 text-pink-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"/></svg></div>;
      case 'PRESCRIPTION':
        return <div className="p-2.5 bg-orange-50/80 text-orange-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"/></svg></div>;
      case 'PAYMENT':
        return <div className="p-2.5 bg-emerald-50/80 text-emerald-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/></svg></div>;
      case 'ADMISSION':
        return <div className="p-2.5 bg-red-50/80 text-red-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg></div>;
      default:
        return <div className="p-2.5 bg-slate-50/80 text-slate-600 rounded-xl"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></div>;
    }
  };

  return (
    <header className="h-[72px] md:h-[88px] bg-surface flex items-center justify-between px-4 md:px-8 relative z-[100] border-b border-outline-variant/10">
      <div className="flex items-center gap-3 min-w-0">
        {/* Hamburger menu for mobile */}
        <button 
          onClick={onMenuClick}
          className="p-2 -ml-2 text-on-surface-variant hover:text-primary transition-colors md:hidden shrink-0"
          aria-label="Menu"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        
        <h1 className="font-display text-lg sm:text-xl md:text-[26px] font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-primary via-primary/80 to-primary-container truncate">
          {getPageTitle()}
        </h1>
      </div>
      
      <div className="flex items-center gap-6">
        
        {/* Real-time Notification Bell */}
        <div className="relative" ref={notifRef}>
          <button 
            className="text-on-surface-variant hover:text-primary transition-colors relative p-1.5"
            onClick={() => setIsNotifOpen(!isNotifOpen)}
          >
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-error rounded-full border-[2.5px] border-surface animate-pulse"></span>
            )}
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </button>

          {/* Notif Dropdown */}
          {isNotifOpen && (
            <div className="absolute right-0 mt-3 w-[360px] bg-white rounded-3xl shadow-2xl border border-slate-100 py-1 animate-fade-in z-[110] overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-50 flex items-center justify-between bg-slate-50/50">
                <h3 className="font-black text-slate-900 text-sm tracking-wide uppercase">Thông báo</h3>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <span className="bg-indigo-650 text-white text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shadow-sm">
                      {unreadCount} Mới
                    </span>
                  )}
                  {notifications.length > 0 && (
                    <button onClick={markAllAsRead} className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors uppercase tracking-wide">
                      Đã đọc tất cả
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-[400px] overflow-y-auto custom-scrollbar">
                {notifications.length === 0 ? (
                  <div className="p-10 text-center text-slate-400">
                    <svg className="w-12 h-12 mx-auto mb-3 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
                    <p className="text-xs font-bold uppercase tracking-wider">Bạn không có thông báo nào</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-50">
                    {notifications.map((n: NotificationItem) => (
                      <div 
                        key={n.id} 
                        onClick={() => {
                          markAsRead(n.id);
                          setIsNotifOpen(false);
                          navigate(n.link);
                        }}
                        className={`p-4 hover:bg-slate-50 cursor-pointer flex gap-3.5 transition-colors relative ${!n.isRead ? 'bg-indigo-50/20' : ''}`}
                      >
                        {!n.isRead && (
                          <div className="absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-indigo-650 rounded-full"></div>
                        )}
                        <div className="shrink-0 ml-1">
                          {getNotificationIcon(n.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs ${!n.isRead ? 'font-bold text-slate-800' : 'font-semibold text-slate-500'} leading-relaxed line-clamp-2`}>
                            {n.message}
                          </p>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-1.5">
                            {formatTimeAgo(n.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {notifications.length > 0 && (
                <div className="px-4 py-3 border-t border-slate-50 bg-slate-50/50 flex justify-center mt-auto">
                  <button onClick={clearAll} className="text-[10px] font-black uppercase tracking-wider text-slate-400 hover:text-rose-600 transition-colors">
                    Xóa tất cả thông báo
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        
        <div className="h-8 w-px bg-outline-variant/30"></div>
        
        <div className="relative" ref={dropdownRef}>
          <div 
            className="flex items-center gap-3 cursor-pointer group"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          >
            <div className="w-11 h-11 rounded-full bg-primary-container text-white flex items-center justify-center font-bold text-sm shadow-sm group-hover:shadow-md transition-shadow">
              {getInitials(user?.fullName || 'User')}
            </div>
            <div className="hidden sm:block">
              <p className="font-body text-sm font-semibold text-on-surface group-hover:text-primary transition-colors">
                {user?.fullName || 'Đang tải...'}
              </p>
              <p className="font-body text-xs text-on-surface-variant">
                {getRoleNameInVietnamese(user?.roleName)}
              </p>
            </div>
          </div>

          {/* User Profile Dropdown */}
          {isDropdownOpen && (
            <div className="absolute right-0 mt-3 w-56 bg-surface-container-lowest rounded-2xl shadow-ambient border border-outline-variant/30 py-2 animate-fade-in z-[110]">
              <div 
                className="px-4 py-3 hover:bg-surface-container-low cursor-pointer flex items-center gap-3 transition-colors"
                onClick={() => {
                  navigate('/profile');
                  setIsDropdownOpen(false);
                }}
              >
                <svg className="w-5 h-5 text-on-surface-variant" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <span className="font-body text-sm font-semibold text-on-surface">Hồ sơ cá nhân</span>
              </div>
              
              <div className="h-px bg-outline-variant/30 my-1"></div>
              
              <div 
                className="px-4 py-3 hover:bg-error-container/10 cursor-pointer flex items-center gap-3 transition-colors text-error"
                onClick={handleLogout}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                <span className="font-body text-sm font-semibold">Đăng xuất</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
