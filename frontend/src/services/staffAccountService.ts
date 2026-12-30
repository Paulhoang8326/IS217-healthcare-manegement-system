import api from './api';

export interface StaffAccount {
  accountId: number;
  email: string;
  fullName: string;
  roleId: number;
  roleName: string;
  isActive: number;
}

type StaffUpdate = Omit<StaffAccount, 'accountId' | 'roleName'> & { password?: string };

export const getStaffAccounts = () => api.get<unknown, StaffAccount[]>('/api/accounts/staff');

export const updateStaffAccount = (id: number, data: StaffUpdate) =>
  api.put<unknown, StaffAccount>(`/api/accounts/staff/${id}`, data);
