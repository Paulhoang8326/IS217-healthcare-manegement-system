import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, PackageOpen, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { getMedicines, getMedicineLots, deactivateMedicineLot } from '../../services/prescriptionService';
import { Expiry, FilterSelect, ReloadButton, SearchField, Summary } from './PharmacyControls';
import {
  formatDate, formatPrice, isLotExpired, isLotNearExpiry, requestError, type Medicine, type MedicineLot,
} from './inventory';
import medicineArt from './inventory-medicine.svg';
import expiryArt from './inventory-expiry.svg';
import expiredArt from './pharmacy-expired.svg';
import ui from './Pharmacy.module.css';
import styles from './MedicineImportHistoryPage.module.css';

const filters = {
  all: 'Tất cả hạn dùng',
  normal: 'Bình thường',
  near_expiry: 'Cận hạn (≤ 30 ngày)',
  expired: 'Đã hết hạn',
};
type Filter = keyof typeof filters;
const columns = {
  medicineName: 'Tên thuốc / hoạt chất',
  lotNumber: 'Số lô',
  expiryDate: 'Hạn sử dụng',
  quantity: 'Tồn kho',
  importPrice: 'Giá nhập',
  total: 'Giá trị tồn',
};
type Column = keyof typeof columns;

export default function MedicineImportHistoryPage() {
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [lots, setLots] = useState<MedicineLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: Column; ascending: boolean } | null>(null);

  const fetchHistory = () => Promise.all([getMedicines(), getMedicineLots()])
    .then(([medsRes, lotsRes]) => {
      setMedicines(medsRes.data || medsRes || []);
      setLots(lotsRes.data || lotsRes || []);
      setFailed(false);
    })
    .catch(err => {
      console.error('Error loading import history:', err);
      setFailed(true);
      toast.error('Không thể tải lịch sử nhập thuốc. Vui lòng kiểm tra lại kết nối.');
    })
    .finally(() => setLoading(false));

  useEffect(() => { fetchHistory(); }, []);

  const loadData = () => {
    setLoading(true);
    return fetchHistory();
  };

  const handleDeleteLot = async (lotId: number, lotNumber: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy bỏ lô thuốc "${lotNumber}" ra khỏi kho?\nHành động này sẽ ẩn lô thuốc khỏi danh mục quản lý và không thể hoàn tác.`)) {
      return;
    }

    try {
      await deactivateMedicineLot(lotId);
      toast.success(`Đã hủy bỏ lô thuốc "${lotNumber}" thành công!`);
      await loadData();
    } catch (err) {
      console.error(err);
      toast.error(`Lỗi khi hủy lô thuốc: ${requestError(err)}`);
    }
  };

  const byId = new Map(medicines.map(medicine => [medicine.medicineId, medicine]));
  const rows = lots.map(lot => {
    const med = byId.get(lot.medicineId);
    return {
      ...lot,
      medicineName: lot.medicineName || med?.medicineName || '',
      activeIngredient: med?.activeIngredient || '',
      unit: med?.unit || 'đơn vị',
      total: (lot.importPrice || 0) * (lot.quantity || 0),
      expired: isLotExpired(lot.expiryDate),
      near: isLotNearExpiry(lot.expiryDate),
    };
  });

  // The count excludes empty lots. The expiry filter also shows empty lots.
  const summary = [
    { key: 'all', label: 'Tổng số lô', tone: 'blue', unit: 'lô', art: medicineArt,
      value: rows.length, hint: 'Tất cả lô thuốc trong kho' },
    { key: 'near_expiry', label: 'Sắp hết hạn', tone: 'amber', unit: 'lô', art: expiryArt,
      value: rows.filter(row => row.near && row.quantity > 0).length, hint: 'Lô còn hàng và hết hạn trong 30 ngày tới' },
    { key: 'expired', label: 'Đã hết hạn', tone: 'red', unit: 'lô', art: expiredArt,
      value: rows.filter(row => row.expired).length, hint: 'Lô đã quá hạn sử dụng' },
  ] as const;

  const term = searchQuery.toLowerCase();
  const visible = rows.filter(row => {
    if (filter === 'expired' && !row.expired) return false;
    if (filter === 'near_expiry' && (row.expired || !row.near)) return false;
    if (filter === 'normal' && (row.expired || row.near)) return false;
    return [row.lotNumber || '', row.medicineName, row.activeIngredient].some(s => s.toLowerCase().includes(term));
  });

  if (sort) {
    visible.sort((a, b) => {
      const left = a[sort.key];
      const right = b[sort.key];
      if (left == null || right == null) return Number(left == null) - Number(right == null);
      const delta = typeof left === 'number' ? left - Number(right) : left.localeCompare(String(right), 'vi', { numeric: true });
      return sort.ascending ? delta : -delta;
    });
  }

  return (
    <section className={ui.inventory} aria-label="Lịch sử nhập thuốc">
      <div className={ui.heading}><h1>Lịch sử nhập thuốc</h1></div>
      <Summary<Filter> label="Lọc theo hạn sử dụng" items={summary} selected={filter}
        onChange={setFilter} loading={loading || failed} />

      <div className={ui.panel}>
        <div className={ui.toolbar}>
          <SearchField value={searchQuery} onChange={setSearchQuery} placeholder="Tìm số lô, tên thuốc, hoạt chất..." />
          <FilterSelect<Filter> label="Hạn dùng" options={filters} value={filter} onChange={setFilter} />
          <ReloadButton loading={loading} onClick={loadData} />
        </div>
        {loading || failed || !visible.length ? (
          <div className={ui.empty} role="status">
            {loading ? <><RefreshCw className="animate-spin" /> Đang tải lịch sử nhập thuốc...</> : failed ? <>
              <PackageOpen /> Không thể tải lịch sử nhập thuốc.
              <button className={ui.secondary} onClick={loadData}>Thử lại</button>
            </> : <>
              <PackageOpen /> Không tìm thấy lịch sử nhập lô thuốc nào phù hợp.
              {(searchQuery || filter !== 'all') && (
                <button className={ui.secondary} onClick={() => { setSearchQuery(''); setFilter('all'); }}>Xóa bộ lọc</button>
              )}
            </>}
          </div>
        ) : (
          <table className={styles.history} aria-label="Các lô thuốc đã nhập">
            <thead>
              <tr>
                {(Object.keys(columns) as Column[]).map(key => {
                  const active = sort?.key === key;
                  const Icon = !active ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown;
                  return (
                    <th scope="col" key={key} aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
                      <button onClick={() => setSort({ key, ascending: !active || !sort.ascending })}>
                        {columns[key]} <Icon size={13} />
                      </button>
                    </th>
                  );
                })}
                <th scope="col"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.medicineLotId}>
                  <td className={styles.name}>
                    <strong>{row.medicineName}</strong>
                    <small>{row.activeIngredient || 'Chưa cập nhật hoạt chất'}</small>
                  </td>
                  <td className={styles.code}>
                    <span>{row.lotNumber}</span>
                    {row.importDate && <small>Nhập {formatDate(row.importDate)}</small>}
                  </td>
                  <td className={styles.date}>
                    <Expiry date={row.expiryDate} />
                    <small>NSX {formatDate(row.manufacturingDate)}</small>
                  </td>
                  <td className={styles.qty}><b>{row.quantity?.toLocaleString('vi-VN')}</b> {row.unit}</td>
                  <td className={styles.price}>{row.importPrice ? formatPrice(row.importPrice) : '—'}</td>
                  <td className={styles.total}>{formatPrice(row.total)}</td>
                  <td className={styles.remove}>
                    <button className={ui.danger} title="Hủy bỏ lô thuốc"
                      aria-label={'Hủy bỏ lô thuốc ' + row.lotNumber + ' · ' + row.medicineName}
                      onClick={() => handleDeleteLot(row.medicineLotId, row.lotNumber)}><Trash2 /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && !failed && <p className={ui.footer} aria-live="polite">Hiển thị {visible.length} / {rows.length} lô thuốc</p>}
      </div>
    </section>
  );
}
