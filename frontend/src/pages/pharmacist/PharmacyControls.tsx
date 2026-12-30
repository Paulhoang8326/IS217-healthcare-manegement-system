import { ChevronDown, Clock3, ListFilter, RefreshCw, Search, X } from 'lucide-react';
import { formatDate, isLotExpired, isLotNearExpiry } from './inventory';
import styles from './Pharmacy.module.css';

type SummaryItem<T> = {
  key: T;
  label: string;
  value: number;
  unit: string;
  hint: string;
  art: string;
  tone: 'blue' | 'mint' | 'amber' | 'red';
};

export function Summary<T extends string>({ label, items, selected, onChange, loading }: {
  label: string;
  items: readonly SummaryItem<T>[];
  selected: T;
  onChange: (key: T) => void;
  loading: boolean;
}) {
  return (
    <div className={styles.summary} role="group" aria-label={label}>
      {items.map(({ key, label, value, unit, art, hint, tone }) => (
        <button key={key} type="button" title={hint} data-tone={tone}
          aria-pressed={selected === key}
          onClick={() => onChange(selected === key ? items[0].key : key)}>
          <span>{label}</span>
          <strong>{loading ? '—' : value} <small>{unit}</small></strong>
          <img src={art} alt="" />
        </button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder, label = placeholder }: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
}) {
  return (
    <div className={styles.search}>
      <Search size={18} />
      <input type="text" value={value} placeholder={placeholder}
        aria-label={label} onChange={e => onChange(e.target.value)} />
      {value && <button type="button" className={styles.icon} onClick={() => onChange('')} aria-label="Xóa tìm kiếm"><X /></button>}
    </div>
  );
}

export function FilterSelect<T extends string>({ value, options, onChange, label }: {
  value: T;
  options: Record<T, string>;
  onChange: (key: T) => void;
  label: string;
}) {
  return (
    <label className={styles.filter}>
      <ListFilter size={17} />
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value as T)}>
        {Object.entries<string>(options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}

export function ReloadButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button className={styles.reload} type="button" title="Tải lại dữ liệu" onClick={onClick} disabled={loading}>
      <RefreshCw className={loading ? 'animate-spin' : ''} />
    </button>
  );
}

export function Expiry({ date }: { date: string | null }) {
  const expired = isLotExpired(date);
  const near = !expired && isLotNearExpiry(date);
  const status = expired ? 'Hết hạn' : near ? 'Cận hạn' : undefined;
  return (
    <span className={expired ? styles.expired : near ? styles.near : undefined} title={status}>
      {status && <><Clock3 size={14} /><span className="sr-only">{status} </span></>}
      {formatDate(date)}
    </span>
  );
}
