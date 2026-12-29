import React, { useState, useEffect, useMemo } from 'react';
import { ArrowDownAZ, ArrowUpZA, Search } from 'lucide-react';
import StaffFormModal from '../../components/staff/StaffFormModal';
import { notifyAccountNameSaved } from '../../hooks/useHeaderAccount';
import { deleteAccount } from '../../services/accountService';
import { getStaffAccounts, type StaffAccount } from '../../services/staffAccountService';
import { toast } from 'react-hot-toast';
import { showConfirm } from '../../components/common/ConfirmModal';

const collator = new Intl.Collator('vi', { sensitivity: 'accent', numeric: true });

function normalizeSearch(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/\s+/g, ' ');
}

const StaffListPage: React.FC = () => {
  const [staffList, setStaffList] = useState<StaffAccount[]>([]);
  const [search, setSearch] = useState('');
  const [ascending, setAscending] = useState(true);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<StaffAccount | null>(null);

  const query = normalizeSearch(search);
  const visibleStaff = useMemo(() => staffList
    .filter(account => !query || normalizeSearch(account.fullName).includes(query)
      || account.email.toLowerCase().includes(query) || String(account.accountId).includes(query))
    .sort((a, b) => (ascending ? 1 : -1) * collator.compare(a.fullName.trim(), b.fullName.trim())
      || a.accountId - b.accountId), [staffList, query, ascending]);

  useEffect(() => {
    let active = true;
    getStaffAccounts()
      .then(accounts => { if (active) setStaffList(accounts); })
      .catch(() => { if (active) toast.error('Không thể tải danh sách nhân sự'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleSaved = (saved: StaffAccount) => {
    if (selectedStaff) notifyAccountNameSaved(saved);
    setStaffList(list => {
      const others = list.filter(account => account.accountId !== saved.accountId);
      return saved.isActive ? [...others, saved] : others;
    });
    setSearch('');
    setIsModalOpen(false);
  };

  const openAddModal = () => {
    setSelectedStaff(null);
    setIsModalOpen(true);
  };

  const openEditModal = (staff: StaffAccount) => {
    setSelectedStaff(staff);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: number) => {
    const confirmDelete = await showConfirm(
      'Bạn có chắc chắn muốn xóa nhân sự này?',
      {
        title: 'Xóa nhân sự',
        confirmText: 'Xóa',
        cancelText: 'Hủy bỏ',
        type: 'danger',
      }
    );

    if (confirmDelete) {
      try {
        await deleteAccount(id);
        toast.success('Xóa nhân sự thành công');
        setStaffList(list => list.filter(account => account.accountId !== id));
      } catch {
        toast.error('Không thể xóa nhân sự');
      }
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
    <div className="pb-20 px-4 md:px-8 max-w-7xl mx-auto animate-fade-in space-y-8">
      {/* Action Section */}
      <div className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search aria-hidden="true" className="absolute left-5 top-1/2 -translate-y-1/2 text-on-surface-variant" size={19} />
          <input
            type="search"
            aria-label="Tìm nhân sự"
            placeholder="Tìm theo họ tên, email hoặc ID"
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="w-full rounded-2xl border border-outline-variant/40 bg-surface-container-lowest py-4 pl-12 pr-4 text-sm font-body text-on-surface outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
          />
        </div>
        <button 
          disabled={loading}
          onClick={openAddModal}
          className="group relative shrink-0 justify-center bg-primary text-white font-body font-bold text-sm px-8 py-4 rounded-2xl shadow-lg shadow-primary/20 hover:shadow-xl hover:shadow-primary/30 hover:-translate-y-0.5 transition-all flex items-center gap-3 overflow-hidden"
        >
          <div className="absolute inset-0 bg-white/10 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
          <svg className="w-5 h-5 relative" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
          </svg>
          <span className="relative">Thêm nhân sự mới</span>
        </button>
      </div>

      {/* Table Section */}
      <div className="bg-surface-container-lowest rounded-[32px] shadow-ambient border border-outline-variant/20 overflow-hidden backdrop-blur-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/40">
                <th aria-sort={ascending ? 'ascending' : 'descending'} className="py-6 px-8 text-[10px] font-bold text-on-surface-variant border-b border-outline-variant/20">
                  <button
                    className="inline-flex items-center gap-2 uppercase tracking-widest whitespace-nowrap hover:text-primary"
                    onClick={() => setAscending(value => !value)}
                    title={ascending ? 'Sắp xếp Z–A' : 'Sắp xếp A–Z'}
                  >
                    Nhân viên
                    {ascending ? <ArrowDownAZ size={17} /> : <ArrowUpZA size={17} />}
                  </button>
                </th>
                <th className="py-6 px-8 text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-outline-variant/20">Liên hệ</th>
                <th className="py-6 px-8 text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-outline-variant/20 text-center">Vai trò</th>
                <th className="py-6 px-8 text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-outline-variant/20 text-center">Trạng thái</th>
                <th className="py-6 px-8 text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-b border-outline-variant/20 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-20 text-center font-body text-sm text-on-surface-variant">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
                      Đang tải dữ liệu...
                    </div>
                  </td>
                </tr>
              ) : visibleStaff.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-20 text-center font-body text-sm text-on-surface-variant">
                    {query ? 'Không tìm thấy nhân sự phù hợp.' : 'Không có dữ liệu nhân sự nào.'}
                  </td>
                </tr>
              ) : visibleStaff.map((account) => (
                <tr key={account.accountId} className="group hover:bg-surface-container-low/40 transition-all duration-300">
                  <td className="py-5 px-8">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-primary-container/30 text-primary flex items-center justify-center font-bold text-base shadow-inner group-hover:scale-110 transition-transform duration-300">
                        {account.fullName?.split(' ').pop()?.charAt(0) || 'U'}
                      </div>
                      <div>
                        <p className="font-body text-base font-bold text-on-surface group-hover:text-primary transition-colors">{account.fullName}</p>
                        <p className="font-body text-[10px] text-on-surface-variant/70 font-bold uppercase tracking-widest mt-0.5">ID: {account.accountId}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-5 px-8 font-body text-sm font-medium text-on-surface/80 italic">{account.email}</td>
                  <td className="py-5 px-8 text-center">
                    <span className="inline-flex px-4 py-1.5 rounded-full bg-primary/5 border border-primary/10 text-primary text-[10px] font-extrabold uppercase tracking-widest">
                      {getRoleNameInVietnamese(account.roleName)}
                    </span>
                  </td>
                  <td className="py-5 px-8 text-center">
                    <div className="flex items-center justify-center gap-2.5">
                      <div className={`w-2 h-2 rounded-full shadow-sm ${account.isActive ? 'bg-emerald-500 shadow-emerald-200' : 'bg-error shadow-error-200'}`}></div>
                      <span className={`font-body text-[11px] font-bold ${account.isActive ? 'text-emerald-600' : 'text-error'}`}>
                        {account.isActive ? 'Hoạt động' : 'Tạm ngừng'}
                      </span>
                    </div>
                  </td>
                  <td className="py-5 px-8 text-right">
                    <div className="flex items-center justify-end gap-3 transition-all duration-300">
                      <button 
                        onClick={() => openEditModal(account)}
                        className="p-2.5 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-white transition-all shadow-sm border border-primary/20"
                        title="Chỉnh sửa"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                      <button 
                        onClick={() => handleDelete(account.accountId)}
                        className="p-2.5 rounded-xl bg-error/10 text-error hover:bg-error hover:text-white transition-all shadow-sm border border-error/20"
                        title="Xóa"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bg-surface-container-low/20 py-4 px-8 border-t border-outline-variant/10">
          <p className="font-body text-[10px] text-on-surface-variant/60 font-bold uppercase tracking-widest">
            {query ? `Tìm thấy ${visibleStaff.length} / ${staffList.length}` : `Tổng cộng: ${staffList.length}`} nhân viên y tế
          </p>
        </div>
      </div>

      {isModalOpen && (
        <StaffFormModal
          onClose={() => setIsModalOpen(false)}
          onSuccess={handleSaved}
          staffData={selectedStaff}
        />
      )}
    </div>
  );
};

export default StaffListPage;
