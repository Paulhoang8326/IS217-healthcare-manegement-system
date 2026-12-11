import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle, HelpCircle, Info } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  type?: 'info' | 'warning' | 'danger';
  onClose: (result: boolean) => void;
}

const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  message,
  confirmText,
  cancelText,
  type = 'warning',
  onClose,
}) => {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    // Small delay to trigger animation
    const timer = setTimeout(() => setIsMounted(true), 10);
    return () => clearTimeout(timer);
  }, []);

  const handleAction = (result: boolean) => {
    setIsMounted(false);
    setTimeout(() => {
      onClose(result);
    }, 200); // Wait for transition out
  };

  // Get icon based on type
  const getIcon = () => {
    switch (type) {
      case 'danger':
        return (
          <div className="w-14 h-14 bg-red-50 rounded-2xl flex items-center justify-center text-red-500 shadow-sm mb-4 animate-bounce-subtle">
            <AlertTriangle className="w-7 h-7" />
          </div>
        );
      case 'info':
        return (
          <div className="w-14 h-14 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-500 shadow-sm mb-4">
            <Info className="w-7 h-7" />
          </div>
        );
      case 'warning':
      default:
        return (
          <div className="w-14 h-14 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-500 shadow-sm mb-4 animate-pulse-subtle">
            <HelpCircle className="w-7 h-7" />
          </div>
        );
    }
  };

  // Get confirm button class based on type
  const getConfirmButtonClass = () => {
    switch (type) {
      case 'danger':
        return 'flex-1 px-5 py-3 rounded-2xl font-body text-sm font-bold text-white bg-red-600 hover:bg-red-700 shadow-lg shadow-red-100 hover:shadow-red-200 transition-all active:scale-[0.98]';
      case 'info':
        return 'flex-1 px-5 py-3 rounded-2xl font-body text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-100 hover:shadow-blue-200 transition-all active:scale-[0.98]';
      case 'warning':
      default:
        return 'flex-1 px-5 py-3 rounded-2xl font-body text-sm font-bold text-white bg-primary hover:bg-primary/95 shadow-lg shadow-primary/10 hover:shadow-primary/20 transition-all active:scale-[0.98]';
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 ${
        isMounted ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        className={`bg-white w-full max-w-sm rounded-[28px] shadow-2xl p-6 flex flex-col items-center text-center border border-slate-50 transition-all duration-300 ${
          isMounted ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
      >
        {getIcon()}

        <h3 className="font-display text-lg font-bold text-slate-800 leading-tight px-1">
          {title}
        </h3>
        
        <p className="font-body text-sm text-slate-500 mt-3 px-1 leading-relaxed">
          {message}
        </p>

        <div className="flex gap-3 w-full mt-6">
          <button
            onClick={() => handleAction(false)}
            className="flex-1 px-5 py-3 rounded-2xl font-body text-sm font-bold text-slate-500 bg-slate-100 hover:bg-slate-200 transition-all active:scale-[0.98]"
          >
            {cancelText}
          </button>
          
          <button
            onClick={() => handleAction(true)}
            className={getConfirmButtonClass()}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

export interface ShowConfirmOptions {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  type?: 'info' | 'warning' | 'danger';
}

export const showConfirm = (
  message: string,
  options?: ShowConfirmOptions
): Promise<boolean> => {
  return new Promise((resolve) => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);

    const handleClose = (result: boolean) => {
      root.unmount();
      div.remove();
      resolve(result);
    };

    root.render(
      <ConfirmDialog
        title={options?.title || 'Xác nhận'}
        message={message}
        confirmText={options?.confirmText || 'Đồng ý'}
        cancelText={options?.cancelText || 'Hủy bỏ'}
        type={options?.type || 'warning'}
        onClose={handleClose}
      />
    );
  });
};
