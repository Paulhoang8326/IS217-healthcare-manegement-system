import React, { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import toast from 'react-hot-toast';

export interface NotificationItem {
  id: string;
  type: string;
  message: string;
  timestamp: Date;
  isRead: boolean;
  link: string;
}

interface NotificationContextType {
  notifications: NotificationItem[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearAll: () => void;
  socketStatus: 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED';
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};

export const NotificationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [socketStatus, setSocketStatus] = useState<'CONNECTING' | 'CONNECTED' | 'DISCONNECTED'>('DISCONNECTED');
  const [isPatient, setIsPatient] = useState(false);

  // Load from local storage on mount
  useEffect(() => {
    const role = localStorage.getItem('role');
    const token = localStorage.getItem('token');
    
    if (token && role === 'ROLE_PATIENT') {
      setIsPatient(true);
      const saved = localStorage.getItem('health_notifications');
      if (saved) {
        try {
          const parsed = JSON.parse(saved).map((n: any) => ({
            ...n,
            timestamp: new Date(n.timestamp)
          }));
          setNotifications(parsed);
        } catch (e) {
          console.error("Failed to parse notifications", e);
        }
      }
    }
  }, []);

  // Save to local storage whenever notifications change
  useEffect(() => {
    if (isPatient) {
      localStorage.setItem('health_notifications', JSON.stringify(notifications));
    }
  }, [notifications, isPatient]);

  // WebSocket Connection
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;

    const connectWS = () => {
      try {
        setSocketStatus('CONNECTING');
        const apiUrl = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? window.location.origin : "http://localhost:8080");
        const wsProto = apiUrl.startsWith("https") ? "wss" : "ws";
        const wsHost = apiUrl.replace(/^https?:\/\//, "");
        const wsUrl = `${wsProto}://${wsHost}/ws/appointments`;

        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          console.log("Global Notification WebSocket connected");
          setSocketStatus('CONNECTED');
        };

        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            
            // Dispatch global event for pages to reload data
            window.dispatchEvent(new CustomEvent('ws-update', { detail: message }));

            let notifMsg = "";
            let link = "";
            let typeGroup = "";

            if (message.type === 'QUEUE_UPDATE' || message.type === 'APPOINTMENT_UPDATE') {
              notifMsg = message.type === 'QUEUE_UPDATE' 
                ? `Số thứ tự khám của bạn đã cập nhật (Lịch hẹn DK${message.appointmentId})`
                : `Lịch hẹn khám bệnh DK${message.appointmentId} đã được cập nhật trạng thái.`;
              link = '/patient/appointments';
              typeGroup = 'APPOINTMENT';
            } else if (['LAB_TEST_UPDATE', 'SERVICE_UPDATE', 'RESULT_UPDATE'].includes(message.type)) {
              notifMsg = "Kết quả xét nghiệm hoặc dịch vụ cận lâm sàng của bạn vừa được cập nhật!";
              link = '/patient/lab-tests';
              typeGroup = 'LAB_TEST';
            } else if (message.type === 'PAYMENT_UPDATE') {
              notifMsg = `Hóa đơn thanh toán của bạn vừa có cập nhật mới.`;
              link = '/patient/payments';
              typeGroup = 'PAYMENT';
            } else if (message.type === 'MEDICAL_RECORD_UPDATE') {
              notifMsg = "Hồ sơ bệnh án của bạn đã có thông tin cập nhật.";
              link = '/patient/medical-records';
              typeGroup = 'MEDICAL_RECORD';
            } else if (message.type === 'PRESCRIPTION_UPDATE') {
              notifMsg = "Bạn có một đơn thuốc mới được kê hoặc cập nhật.";
              link = '/patient/prescriptions';
              typeGroup = 'PRESCRIPTION';
            } else if (message.type === 'ADMISSION_UPDATE') {
              notifMsg = "Trạng thái nhập viện/giường bệnh của bạn đã cập nhật.";
              link = '/patient/medical-records'; 
              typeGroup = 'ADMISSION';
            }

            if (notifMsg && isPatient) {
              // Add to state
              const newNotif: NotificationItem = {
                id: Date.now().toString() + Math.random().toString(36).substring(7),
                type: typeGroup,
                message: notifMsg,
                timestamp: new Date(),
                isRead: false,
                link: link
              };

              setNotifications(prev => [newNotif, ...prev].slice(0, 50)); // Keep max 50
              
              // Show premium toast
              toast(notifMsg, {
                icon: '🔔',
                duration: 5000,
                style: {
                  borderRadius: '16px',
                  background: '#1e1b4b', // Very dark indigo
                  color: '#fff',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2)',
                  fontWeight: 600,
                  fontSize: '14px',
                },
              });
            }

          } catch (e) {
            console.error("Error parsing global WS message:", e);
          }
        };

        ws.onclose = () => {
          setSocketStatus('DISCONNECTED');
          reconnectTimeout = setTimeout(connectWS, 5000);
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch (e) {
        console.error(e);
      }
    };

    connectWS();

    return () => {
      if (ws) ws.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, [isPatient]);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const markAsRead = (id: string) => {
    setNotifications(prev => 
      prev.map(n => n.id === id ? { ...n, isRead: true } : n)
    );
  };

  const markAllAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
  };

  const clearAll = () => {
    setNotifications([]);
  };

  return (
    <NotificationContext.Provider value={{
      notifications,
      unreadCount,
      markAsRead,
      markAllAsRead,
      clearAll,
      socketStatus
    }}>
      {children}
    </NotificationContext.Provider>
  );
};
