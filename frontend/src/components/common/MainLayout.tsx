import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';

const BookingChat = React.lazy(() => import('../booking/BookingChat'));

const MainLayout: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen w-full bg-surface overflow-hidden relative">
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header onMenuClick={() => setIsSidebarOpen(true)} />
        {/* Mobile-optimized padding for iPhone 14 Pro Max / smaller viewports */}
        <main 
          className="flex-1 overflow-y-auto px-4 pb-4 pt-6 md:px-8 md:pb-8 md:pt-12 custom-scrollbar"
        >
          <div className="min-h-full">
            <Outlet />
          </div>
        </main>
        {localStorage.getItem('role') === 'PATIENT' && (
          <React.Suspense fallback={null}>
            <BookingChat />
          </React.Suspense>
        )}
      </div>
    </div>
  );
};

export default MainLayout;
