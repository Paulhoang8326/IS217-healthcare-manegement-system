import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown,
  PackageOpen, PackagePlus, Pencil, Plus, RefreshCw, Trash2, X,
} from 'lucide-react';
import {
  getMedicines,
  getMedicineLots,
  createMedicineLot,
  updateMedicineLot,
  deactivateMedicineLot,
  createMedicine,
  updateMedicine,
  deactivateMedicine
} from '../../services/prescriptionService';
import {
  filters, formatDate, formatPrice, inventoryRows, requestError, selectRows,
  type Filter, type Medicine, type MedicineLot, type SortKey,
} from './inventory';
import medicineArt from './inventory-medicine.svg';
import stockArt from './inventory-stock.svg';
import expiryArt from './inventory-expiry.svg';
import { Expiry, FilterSelect, ReloadButton, SearchField, Summary } from './PharmacyControls';
import styles from './Pharmacy.module.css';

function Editor({ title, close, children }: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className={styles.dialog} onCancel={close} aria-labelledby="inventory-editor-title">
      <div className={styles.dialogTitle}>
        <h2 id="inventory-editor-title">{title}</h2>
        <button type="button" className={styles.icon} onClick={close} aria-label="Đóng"><X /></button>
      </div>
      {children}
    </dialog>
  );
}

const PharmacyInventoryPage: React.FC = () => {
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [lots, setLots] = useState<MedicineLot[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<SortKey | null>(null);
  const [ascending, setAscending] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [expandedMedicineId, setExpandedMedicineId] = useState<number | null>(null);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] = useState<string>('');
  const [lotNumber, setLotNumber] = useState('');
  const [manufacturingDate, setManufacturingDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState('');
  const [importPrice, setImportPrice] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [modalSubmitting, setModalSubmitting] = useState(false);

  const [editingLotId, setEditingLotId] = useState<number | null>(null);
  const [editQuantity, setEditQuantity] = useState<number>(0);
  const [editPrice, setEditPrice] = useState<number>(0);

  const [isMedModalOpen, setIsMedModalOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);
  const [medName, setMedName] = useState('');
  const [medActiveIngredient, setMedActiveIngredient] = useState('');
  const [medUnit, setMedUnit] = useState('');
  const [medDescription, setMedDescription] = useState('');
  const [medSellingPrice, setMedSellingPrice] = useState<number>(0);
  const [medError, setMedError] = useState<string | null>(null);
  const [medSubmitting, setMedSubmitting] = useState(false);

  const fetchInventory = () => Promise.all([getMedicines(), getMedicineLots()])
    .then(([medsRes, lotsRes]) => {
      setMedicines(medsRes.data || medsRes || []);
      setLots(lotsRes.data || lotsRes || []);
      setLoadFailed(false);
    })
    .catch(err => {
      setLoadFailed(true);
      console.error("Error loading pharmacy inventory:", err);
    })
    .finally(() => setLoading(false));

  useEffect(() => {
    fetchInventory();
  }, []);

  const loadData = () => {
    setLoading(true);
    return fetchInventory();
  };

  const { rows, lowCount, nearCount } = inventoryRows(medicines, lots);
  const visible = selectRows(rows, searchQuery, filter, sort, ascending);
  const summary = [
    { key: 'all', tone: 'blue', label: 'Tổng số thuốc', value: rows.length, unit: 'loại', art: medicineArt, hint: 'Tất cả thuốc đang hoạt động' },
    { key: 'low', tone: 'mint', label: 'Tồn kho thấp', value: lowCount, unit: 'loại', art: stockArt, hint: 'Còn từ 50 đơn vị trở xuống' },
    { key: 'near', tone: 'amber', label: 'Sắp hết hạn', value: nearCount, unit: 'lô', art: expiryArt, hint: 'Lô còn hàng và hết hạn trong 30 ngày tới' },
  ] as const;

  function sortHeader(key: SortKey, label: string) {
    const selected = sort === key;
    const Icon = !selected ? ArrowUpDown : ascending ? ArrowUp : ArrowDown;
    return (
      <th scope="col" aria-sort={selected ? (ascending ? 'ascending' : 'descending') : undefined}>
        <button type="button" onClick={() => {
          setAscending(!selected || !ascending);
          setSort(key);
        }}>
          {label} <Icon size={13} />
        </button>
      </th>
    );
  }

  const handleOpenImportModal = (medicineId = medicines[0]?.medicineId) => {
    setSelectedMedicineId(medicineId?.toString() || '');
    setLotNumber('');
    setManufacturingDate('');
    setExpiryDate('');
    setQuantity('');
    setImportPrice('');
    setFormError(null);
    setIsImportModalOpen(true);
  };

  const handleCreateLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMedicineId || !lotNumber || !quantity || !importPrice || !expiryDate) {
      setFormError("Vui lòng điền đầy đủ các thông tin bắt buộc (*)");
      return;
    }

    const qtyNum = parseInt(quantity);
    const priceNum = parseFloat(importPrice);

    if (isNaN(qtyNum) || qtyNum < 0) {
      setFormError("Số lượng nhập phải lớn hơn hoặc bằng 0");
      return;
    }

    if (isNaN(priceNum) || priceNum < 0) {
      setFormError("Đơn giá nhập phải lớn hơn hoặc bằng 0");
      return;
    }

    if (manufacturingDate && expiryDate <= manufacturingDate) {
      setFormError("Hạn dùng phải nằm sau ngày sản xuất");
      return;
    }

    try {
      setModalSubmitting(true);
      setFormError(null);

      await createMedicineLot({
        medicineId: parseInt(selectedMedicineId),
        lotNumber: lotNumber.trim(),
        manufacturingDate: manufacturingDate || undefined,
        expiryDate,
        quantity: qtyNum,
        importPrice: priceNum
      });

      setIsImportModalOpen(false);
      await loadData();
    } catch (err) {
      console.error(err);
      const msg = requestError(err) || "Không thể nhập lô thuốc. Vui lòng kiểm tra lại.";
      setFormError(msg);
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleStartEditLot = (lot: MedicineLot) => {
    setEditingLotId(lot.medicineLotId);
    setEditQuantity(lot.quantity);
    setEditPrice(lot.importPrice ?? 0);
  };

  const handleSaveEditLot = async (lot: MedicineLot) => {
    try {
      await updateMedicineLot(lot.medicineLotId, {
        medicineId: lot.medicineId,
        lotNumber: lot.lotNumber,
        manufacturingDate: lot.manufacturingDate,
        expiryDate: lot.expiryDate,
        quantity: editQuantity,
        importPrice: editPrice
      });
      setEditingLotId(null);
      await loadData();
    } catch (err) {
      alert("Lỗi khi cập nhật lô: " + requestError(err));
    }
  };

  const handleDeleteLot = async (lotId: number) => {
    if (!window.confirm("Bạn có chắc muốn hủy bỏ lô thuốc này khỏi kho?")) return;
    try {
      await deactivateMedicineLot(lotId);
      await loadData();
    } catch (err) {
      alert("Lỗi khi hủy lô thuốc: " + requestError(err));
    }
  };

  const handleOpenAddMedicineModal = () => {
    setEditingMedicine(null);
    setMedName('');
    setMedActiveIngredient('');
    setMedUnit('');
    setMedDescription('');
    setMedSellingPrice(0);
    setMedError(null);
    setIsMedModalOpen(true);
  };

  const handleOpenEditMedicineModal = (medicine: Medicine) => {
    setEditingMedicine(medicine);
    setMedName(medicine.medicineName || '');
    setMedActiveIngredient(medicine.activeIngredient || '');
    setMedUnit(medicine.unit || '');
    setMedDescription(medicine.description || '');
    setMedSellingPrice(medicine.sellingPrice || 0);
    setMedError(null);
    setIsMedModalOpen(true);
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim() || !medUnit.trim()) {
      setMedError("Vui lòng nhập đầy đủ các thông tin bắt buộc (*)");
      return;
    }

    try {
      setMedSubmitting(true);
      setMedError(null);

      const requestData = {
        medicineName: medName.trim(),
        activeIngredient: medActiveIngredient.trim() || undefined,
        unit: medUnit.trim(),
        description: medDescription.trim() || undefined,
        sellingPrice: medSellingPrice,
      };

      if (editingMedicine) {
        await updateMedicine(editingMedicine.medicineId, requestData);
      } else {
        await createMedicine(requestData);
      }

      setIsMedModalOpen(false);
      await loadData();
    } catch (err) {
      console.error(err);
      const msg = requestError(err) || "Đã xảy ra lỗi. Vui lòng thử lại.";
      setMedError(msg);
    } finally {
      setMedSubmitting(false);
    }
  };

  const handleDeactivateMedicine = async (medicine: Medicine, stock: number) => {
    if (stock > 10) {
      alert(`Không thể ngừng kinh doanh thuốc "${medicine.medicineName}" vì tổng tồn kho hiện tại là ${stock} đơn vị (vượt quá mức cho phép <= 10 đơn vị)`);
      return;
    }

    if (!window.confirm(`Bạn có chắc chắn muốn ngừng kinh doanh thuốc "${medicine.medicineName}"?\nHành động này sẽ ẩn thuốc khỏi danh mục kê đơn.`)) {
      return;
    }

    try {
      await deactivateMedicine(medicine.medicineId);
      await loadData();
    } catch (err) {
      console.error(err);
      alert("Lỗi khi ngừng kinh doanh thuốc: " + requestError(err));
    }
  };

  function renderLots(medicine: Medicine, batches: MedicineLot[]) {
    return (
      <tr className={styles.details}>
        <td colSpan={6}>
          <div className={styles.detailsHead}>
            <h3>Lô thuốc · {medicine.medicineName}</h3>
            <button type="button" onClick={() => handleOpenImportModal(medicine.medicineId)}>
              <Plus size={16} /> Nhập thêm lô
            </button>
          </div>
          {batches.length === 0 && <p>Không có lô thuốc nào đang hoạt động.</p>}
          {batches.length > 0 && (
            <table className={styles.lots} aria-label={'Lô thuốc của ' + medicine.medicineName}>
              <thead>
                <tr>
                  <th>Số lô</th><th>Ngày sản xuất</th><th>Hạn sử dụng</th>
                  <th>Giá nhập</th><th>Tồn kho</th><th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {batches.map(lot => {
                  const editing = editingLotId === lot.medicineLotId;
                  return (
                    <tr key={lot.medicineLotId}>
                      <td data-label="Số lô">{lot.lotNumber}</td>
                      <td data-label="Ngày sản xuất">{formatDate(lot.manufacturingDate)}</td>
                      <td data-label="Hạn dùng"><Expiry date={lot.expiryDate} /></td>
                      <td data-label="Giá nhập">
                        {editing ? (
                          <input type="number" aria-label="Đơn giá nhập" value={editPrice}
                            onChange={e => setEditPrice(parseFloat(e.target.value) || 0)} />
                        ) : lot.importPrice == null ? '—' : formatPrice(lot.importPrice)}
                      </td>
                      <td data-label="Tồn kho">
                        {editing ? (
                          <input type="number" aria-label="Số lượng tồn" value={editQuantity}
                            onChange={e => setEditQuantity(parseInt(e.target.value) || 0)} />
                        ) : lot.quantity.toLocaleString('vi-VN')}
                      </td>
                      <td>
                        <div className={styles.actions}>
                          {editing ? <>
                            <button title="Lưu" className={styles.icon} onClick={() => handleSaveEditLot(lot)}><Check /></button>
                            <button title="Hủy" className={styles.icon} onClick={() => setEditingLotId(null)}><X /></button>
                          </> : <>
                            <button title="Chỉnh sửa số lượng/đơn giá" className={styles.icon} onClick={() => handleStartEditLot(lot)}><Pencil /></button>
                            <button title="Hủy lô này" className={styles.danger} onClick={() => handleDeleteLot(lot.medicineLotId)}><Trash2 /></button>
                          </>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </td>
      </tr>
    );
  }

  return (
    <section className={styles.inventory} aria-label="Kho thuốc">
      <div className={styles.heading}>
        <h1>Kho thuốc</h1>
        <div className={styles.buttons}>
          <button className={styles.secondary} onClick={handleOpenAddMedicineModal}>
            <Plus /> Thêm thuốc
          </button>
          <button className={styles.primary} onClick={() => handleOpenImportModal()}>
            <PackagePlus /> Nhập lô thuốc
          </button>
        </div>
      </div>

      <Summary<Filter> label="Lọc theo tình trạng kho" items={summary} selected={filter}
        onChange={setFilter} loading={loading || loadFailed} />

      <div className={styles.panel}>
        <div className={styles.toolbar}>
          <SearchField value={searchQuery} onChange={setSearchQuery} placeholder="Tìm tên thuốc, hoạt chất..."
            label="Tìm theo tên thuốc hoặc hoạt chất" />
          <FilterSelect<Filter> label="Lọc trạng thái" options={filters} value={filter} onChange={setFilter} />
          <ReloadButton loading={loading} onClick={loadData} />
        </div>

        {loading || loadFailed || !visible.length ? (
          <div className={styles.empty} role="status">
            {loading ? <><RefreshCw className="animate-spin" /> Đang tải kho thuốc...</> : loadFailed ? <>
              <PackageOpen /> Không thể tải kho thuốc.
              <button className={styles.secondary} onClick={loadData}>Thử lại</button>
            </> : <>
              <PackageOpen /> {rows.length ? 'Không có thuốc nào khớp với bộ lọc tìm kiếm.' : 'Chưa có thuốc trong kho.'}
              {(searchQuery || filter !== 'all') && (
                <button className={styles.secondary} onClick={() => { setSearchQuery(''); setFilter('all'); }}>Xóa bộ lọc</button>
              )}
            </>}
          </div>
        ) : (
          <table className={styles.table} aria-label="Danh mục thuốc">
            <thead>
              <tr>
                {sortHeader('name', 'Tên thuốc / hoạt chất')}
                {sortHeader('stock', 'Tồn khả dụng')}
                {sortHeader('price', 'Giá bán')}
                {sortHeader('expiry', 'Hạn gần nhất')}
                <th scope="col">Số lô</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ medicine, stock, expiry, low, batches }) => {
                const id = medicine.medicineId;
                const expanded = expandedMedicineId === id;
                return (
                  <React.Fragment key={id}>
                    <tr className={styles.row} data-expanded={expanded}>
                      <td className={styles.name}>
                        <strong>{medicine.medicineName}</strong>
                        <span>{medicine.activeIngredient || 'Chưa cập nhật hoạt chất'}</span>
                      </td>
                      <td className={styles.stock} data-status={stock === 0 ? 'empty' : low ? 'low' : 'ok'}>
                        <span title={stock === 0 ? 'Hết hàng' : low ? 'Tồn kho thấp' : 'Còn hàng'}>
                          <b>{stock.toLocaleString('vi-VN')}</b> {medicine.unit}
                        </span>
                      </td>
                      <td className={styles.price}>{formatPrice(medicine.sellingPrice ?? 0)}</td>
                      <td className={styles.expiry}>
                        {expiry ? <Expiry date={expiry} /> : batches.length ? 'Không giới hạn' : '—'}
                      </td>
                      <td className={styles.batch}>
                        <button type="button" aria-expanded={expanded} title="Chi tiết lô thuốc"
                          aria-label={'Chi tiết lô thuốc ' + medicine.medicineName}
                          onClick={() => setExpandedMedicineId(expanded ? null : id)}>
                          {batches.length} lô <ChevronDown size={15} />
                        </button>
                      </td>
                      <td className={styles.controls}>
                        <div className={styles.actions}>
                          <button title="Chỉnh sửa thông tin thuốc" className={styles.icon}
                            onClick={() => handleOpenEditMedicineModal(medicine)}><Pencil /></button>
                          <button title="Ngừng kinh doanh thuốc" className={styles.danger}
                            onClick={() => handleDeactivateMedicine(medicine, stock)}><Trash2 /></button>
                        </div>
                      </td>
                    </tr>
                    {expanded && renderLots(medicine, batches)}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        {!loading && !loadFailed && <p className={styles.footer} aria-live="polite">Hiển thị {visible.length} / {rows.length} loại thuốc</p>}
      </div>

      {isImportModalOpen && (
        <Editor title="Nhập lô thuốc mới" close={() => setIsImportModalOpen(false)}>
          <form onSubmit={handleCreateLot}>
            {formError && <p role="alert">{formError}</p>}
            <label className={styles.full}>Dược phẩm *
              <select value={selectedMedicineId} onChange={e => setSelectedMedicineId(e.target.value)}>
                {rows.map(({ medicine }) => (
                  <option key={medicine.medicineId} value={medicine.medicineId}>{medicine.medicineName} ({medicine.unit})</option>
                ))}
              </select>
            </label>
            <label className={styles.full}>Số lô *
              <input type="text" placeholder="Ví dụ: LOT-2024-01" value={lotNumber} onChange={e => setLotNumber(e.target.value)} />
            </label>
            <label>Ngày sản xuất
              <input type="date" value={manufacturingDate} onChange={e => setManufacturingDate(e.target.value)} />
            </label>
            <label>Hạn sử dụng *
              <input type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} />
            </label>
            <label>Số lượng nhập *
              <input type="number" placeholder="Ví dụ: 1000" value={quantity} onChange={e => setQuantity(e.target.value)} />
            </label>
            <label>Giá nhập (đ/đơn vị) *
              <input type="number" placeholder="Ví dụ: 1200" value={importPrice} onChange={e => setImportPrice(e.target.value)} />
            </label>
            <div className={styles.total}>
              Tổng tiền nhập
              <output>{quantity && importPrice ? formatPrice(parseInt(quantity) * parseFloat(importPrice)) : '—'}</output>
            </div>
            <div className={styles.buttons}>
              <button type="button" className={styles.secondary} onClick={() => setIsImportModalOpen(false)}>Hủy</button>
              <button type="submit" className={styles.primary} disabled={modalSubmitting}>
                {modalSubmitting ? 'Đang xử lý...' : 'Xác nhận nhập lô'}
              </button>
            </div>
          </form>
        </Editor>
      )}

      {isMedModalOpen && (
        <Editor title={editingMedicine ? 'Cập nhật thông tin dược phẩm' : 'Thêm dược phẩm mới'}
          close={() => setIsMedModalOpen(false)}>
          <form onSubmit={handleSaveMedicine}>
            {medError && <p role="alert">{medError}</p>}
            <label className={styles.full}>Tên dược phẩm *
              <input type="text" placeholder="Ví dụ: Paracetamol 500mg" value={medName} onChange={e => setMedName(e.target.value)} maxLength={200} required />
            </label>
            <label className={styles.full}>Hoạt chất chính
              <input type="text" placeholder="Ví dụ: Paracetamol" value={medActiveIngredient} onChange={e => setMedActiveIngredient(e.target.value)} maxLength={200} />
            </label>
            <label>Đơn vị tính *
              <input type="text" placeholder="Ví dụ: Viên, Hộp, Chai" value={medUnit} onChange={e => setMedUnit(e.target.value)} maxLength={50} required />
            </label>
            <label>Giá bán (VNĐ) *
              <input type="number" placeholder="Ví dụ: 5000" value={medSellingPrice || ''} onChange={e => setMedSellingPrice(parseFloat(e.target.value) || 0)} min={0} required />
            </label>
            <label className={styles.full}>Mô tả chi tiết
              <textarea placeholder="Mô tả công dụng, cách dùng hoặc lưu ý..." value={medDescription}
                onChange={e => setMedDescription(e.target.value)} rows={3} maxLength={500} />
            </label>
            <div className={styles.buttons}>
              <button type="button" className={styles.secondary} onClick={() => setIsMedModalOpen(false)}>Hủy</button>
              <button type="submit" className={styles.primary} disabled={medSubmitting}>
                {medSubmitting ? 'Đang xử lý...' : editingMedicine ? 'Lưu thay đổi' : 'Thêm dược phẩm'}
              </button>
            </div>
          </form>
        </Editor>
      )}
    </section>
  );
};

export default PharmacyInventoryPage;
