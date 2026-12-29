import React, { useState, useEffect } from 'react';
import { getRoles } from '../../services/staffService';
import { createAccount } from '../../services/accountService';
import { updateStaffAccount, type StaffAccount } from '../../services/staffAccountService';
import { toast } from 'react-hot-toast';

interface StaffFormModalProps {
  onClose: () => void;
  onSuccess: (saved: StaffAccount) => void;
  staffData: StaffAccount | null;
}

interface Role {
  roleId: number;
  roleName: string;
  description?: string;
}

const StaffFormModal: React.FC<StaffFormModalProps> = ({ onClose, onSuccess, staffData }) => {
  const [roles, setRoles] = useState<Role[]>([]);
  const [formData, setFormData] = useState({
    email: staffData?.email ?? '',
    password: '',
    fullName: staffData?.fullName ?? '',
    roleId: staffData?.roleId ?? '',
    isActive: staffData?.isActive ?? 1,
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    getRoles().then((data: Role[]) => {
      if (!active) return;
      const available = data.filter(role => !['PATIENT', 'ROLE_PATIENT'].includes(role.roleName));
      setRoles(available);
      if (available.length) {
        setFormData(prev => ({ ...prev, roleId: prev.roleId || available[0].roleId }));
      }
    }).catch(() => { if (active) toast.error('Không thể tải danh sách vai trò'); });
    return () => { active = false; };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleToggleActive = () => {
    setFormData(prev => ({ ...prev, isActive: prev.isActive === 1 ? 0 : 1 }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = {
      ...formData,
      fullName: formData.fullName.trim(),
      roleId: Number(formData.roleId),
      password: formData.password || undefined,
    };
    if (!data.fullName) {
      toast.error('Họ tên không được để trống');
      return;
    }
    setLoading(true);
    try {
      const saved: StaffAccount = staffData
        ? await updateStaffAccount(staffData.accountId, data)
        : await createAccount(data);
      toast.success(staffData ? 'Cập nhật thành công' : 'Thêm nhân sự thành công');
      // QUIRK-NEW: AccountMapper omits the administrator profile in the create response.
      onSuccess(!staffData && saved.roleName === 'ADMIN' ? { ...saved, fullName: data.fullName } : saved);
    } catch (error) {
      const body = (error as { response?: { data?: string | Record<string, string> } }).response?.data;
      const message = typeof body === 'string' ? body : Object.values(body ?? {})[0];
      toast.error(message || 'Không thể lưu nhân sự');
    } finally {
      setLoading(false);
    }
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

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-surface-container-highest/60 backdrop-blur-md transition-opacity animate-fade-in" onClick={onClose}></div>

      <div className="relative w-full max-w-xl bg-surface-container-lowest rounded-[32px] shadow-ambient border border-outline-variant/20 overflow-hidden flex flex-col max-h-[90vh] animate-slide-up">
        <div className="flex justify-between items-center p-8 border-b border-outline-variant/10">
          <div>
            <h2 className="font-display text-2xl font-bold text-on-surface">
              {staffData ? 'Cập nhật nhân sự' : 'Thêm nhân sự mới'}
            </h2>
            <p className="font-body text-xs text-on-surface-variant mt-1 font-medium uppercase tracking-widest">Thông tin tài khoản hệ thống</p>
          </div>
          <button onClick={onClose} className="p-3 rounded-2xl text-on-surface-variant hover:bg-error/10 hover:text-error transition-all">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-8 space-y-8">
          <div className="grid grid-cols-1 gap-8">
            <div className="space-y-3">
              <label htmlFor="staff-name" className="block text-[10px] font-bold tracking-widest uppercase text-on-surface-variant ml-1">Họ và tên nhân viên</label>
              <div className="relative">
                <input 
                  required
                  name="fullName"
                  id="staff-name"
                  value={formData.fullName}
                  onChange={handleChange}
                  placeholder="Ví dụ: Nguyễn Văn An" 
                  className="w-full bg-surface-container-low/50 border border-outline-variant/20 text-sm font-body px-5 py-4 rounded-2xl outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary/30 transition-all text-on-surface font-semibold placeholder:text-on-surface-variant/40" 
                />
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-[10px] font-bold tracking-widest uppercase text-on-surface-variant ml-1">Địa chỉ Email</label>
              <input 
                required
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="email@curator.com" 
                className="w-full bg-surface-container-low/50 border border-outline-variant/20 text-sm font-body px-5 py-4 rounded-2xl outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary/30 transition-all text-on-surface font-semibold placeholder:text-on-surface-variant/40" 
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <label className="block text-[10px] font-bold tracking-widest uppercase text-on-surface-variant ml-1">Mật khẩu</label>
                <input 
                  required={!staffData}
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder={staffData ? "Để trống nếu không đổi" : "••••••••"} 
                  className="w-full bg-surface-container-low/50 border border-outline-variant/20 text-sm font-body px-5 py-4 rounded-2xl outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary/30 transition-all text-on-surface font-semibold placeholder:text-on-surface-variant/40" 
                />
              </div>

              <div className="space-y-3">
                <label className="block text-[10px] font-bold tracking-widest uppercase text-on-surface-variant ml-1">Vai trò hệ thống</label>
                <div className="relative">
                  <select 
                    name="roleId"
                    required
                    value={formData.roleId}
                    onChange={handleChange}
                    className="w-full bg-surface-container-low/50 border border-outline-variant/20 text-sm font-body font-semibold px-5 py-4 rounded-2xl outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary/30 transition-all text-on-surface appearance-none cursor-pointer"
                  >
                    {roles.map(role => (
                      <option key={role.roleId} value={role.roleId}>{role.description || getRoleNameInVietnamese(role.roleName)}</option>
                    ))}
                  </select>
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-on-surface-variant">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
                  </div>
                </div>
              </div>
            </div>

            {staffData && (
              <div className="flex items-center justify-between p-5 rounded-2xl bg-surface-container-low/30 border border-outline-variant/10">
                <div>
                  <p className="font-body text-sm font-bold text-on-surface">Trạng thái tài khoản</p>
                  <p className="font-body text-xs text-on-surface-variant mt-0.5">
                    {formData.isActive ? 'Cho phép truy cập hệ thống' : 'Khi lưu, tài khoản sẽ bị khóa và ẩn khỏi danh sách.'}
                  </p>
                </div>
                <button 
                  type="button"
                  onClick={handleToggleActive}
                  role="switch"
                  aria-label="Trạng thái tài khoản"
                  aria-checked={formData.isActive === 1}
                  className={`relative w-14 h-8 rounded-full transition-all duration-300 ${formData.isActive === 1 ? 'bg-emerald-500' : 'bg-outline-variant/40'}`}
                >
                  <div className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow-sm transition-all duration-300 ${formData.isActive === 1 ? 'translate-x-6' : 'translate-x-0'}`}></div>
                </button>
              </div>
            )}
          </div>

          <div className="pt-6 flex justify-end gap-4">
            <button type="button" onClick={onClose} className="px-8 py-4 rounded-2xl font-body text-sm font-bold text-on-surface-variant hover:bg-surface-container-low transition-all">
              Hủy bỏ
            </button>
            <button 
              type="submit"
              disabled={loading || !roles.length}
              className="px-10 py-4 rounded-2xl font-body text-sm font-bold bg-primary text-white shadow-lg shadow-primary/20 hover:shadow-xl hover:shadow-primary/30 hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:translate-y-0"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                  Đang lưu...
                </div>
              ) : (staffData ? 'Cập nhật ngay' : 'Lưu nhân sự')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default StaffFormModal;
