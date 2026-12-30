import { toLocalDateString } from '../../utils/date.ts';

type Activity = { active?: boolean; isActive?: number };

export type Medicine = Activity & {
  medicineId: number;
  medicineName: string;
  activeIngredient: string | null;
  unit: string;
  description: string | null;
  sellingPrice: number | null;
};

export type MedicineLot = Activity & {
  medicineId: number;
  medicineName?: string | null;
  importDate?: string | null;
  medicineLotId: number;
  lotNumber: string;
  manufacturingDate: string | null;
  expiryDate: string | null;
  quantity: number;
  importPrice: number | null;
};

export type Filter = 'all' | 'low' | 'near' | 'expired';
export type SortKey = 'name' | 'price' | 'stock' | 'expiry';

export const filters = {
  all: 'Tất cả trạng thái',
  low: 'Tồn kho thấp',
  near: 'Sắp hết hạn',
  expired: 'Đã hết hạn',
};

export const formatPrice = (value: number) => value.toLocaleString('vi-VN') + ' đ';
export const formatDate = (value: string | null) => value ? value.split('-').reverse().join('/') : '—';
export const isActive = (item: Activity) => item.active !== false && item.isActive !== 0;

export function requestError(error: unknown) {
  const err = error as { response?: { data?: { message?: string } }; message?: string };
  return err.response?.data?.message || err.message;
}

export function isLotNearExpiry(date: string | null) {
  if (!date) return false;
  const days = Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
  return days >= 0 && days <= 30;
}

export function isLotExpired(date: string | null) {
  return !!date && new Date(date).getTime() < new Date().setHours(0, 0, 0, 0);
}

export function inventoryRows(medicines: Medicine[], lots: MedicineLot[]) {
  const today = toLocalDateString();
  const byMedicine = new Map<number, MedicineLot[]>();
  const activeLots = lots.filter(isActive);
  for (const lot of activeLots) {
    const group = byMedicine.get(lot.medicineId) ?? [];
    group.push(lot);
    byMedicine.set(lot.medicineId, group);
  }

  const near = (lot: MedicineLot) => lot.quantity > 0 && isLotNearExpiry(lot.expiryDate);
  const rows = medicines.filter(isActive).map(medicine => {
    const batches = byMedicine.get(medicine.medicineId) ?? [];
    const stock = batches.reduce((sum, lot) =>
      !lot.expiryDate || lot.expiryDate >= today ? sum + lot.quantity : sum, 0);
    const expiry = batches.map(lot => lot.expiryDate).filter((d): d is string => !!d).sort()[0] ?? null;
    return {
      medicine, batches, stock, expiry,
      low: stock <= 50,
      near: batches.some(near),
      expired: batches.some(lot => isLotExpired(lot.expiryDate)),
    };
  });

  return {
    rows,
    lowCount: rows.filter(row => row.low).length,
    nearCount: activeLots.filter(near).length,
  };
}

type Row = ReturnType<typeof inventoryRows>['rows'][number];

export function selectRows(rows: Row[], query: string, filter: Filter, sort: SortKey | null, ascending: boolean) {
  const term = query.toLowerCase();
  const matches = rows.filter(row => (filter === 'all' || row[filter]) && (
    row.medicine.medicineName.toLowerCase().includes(term) ||
    row.medicine.activeIngredient?.toLowerCase().includes(term)
  ));
  if (!sort) return matches;
  const direction = ascending ? 1 : -1;
  return matches.sort((a, b) => {
    switch (sort) {
      case 'name':
        return direction * a.medicine.medicineName.localeCompare(b.medicine.medicineName, 'vi');
      case 'price':
        return direction * ((a.medicine.sellingPrice ?? 0) - (b.medicine.sellingPrice ?? 0));
      case 'stock':
        return direction * (a.stock - b.stock);
      case 'expiry':
        if (!a.expiry || !b.expiry) return Number(!a.expiry) - Number(!b.expiry);
        return direction * a.expiry.localeCompare(b.expiry);
    }
  });
}
