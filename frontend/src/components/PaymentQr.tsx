import { useEffect, useState } from 'react';
import api from '../services/api';
import { buildSepayQr, type SepayQrConfig } from '../utils/sepayQr';

export function PaymentQr({ amount, code, imageClassName }: { amount: number; code: string; imageClassName?: string }) {
  const [config, setConfig] = useState<SepayQrConfig | null>(null);
  const [confirmed, setConfirmed] = useState('');
  const [failed, setFailed] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.get<unknown, SepayQrConfig>('/api/payment-records/sepay/config', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setConfig(data); })
      .catch(() => { if (!controller.signal.aborted) setConfig({ mode: 'disabled', bank: null, account: null }); });
    return () => controller.abort();
  }, []);

  if (!config) return <small role="status">Đang tải cấu hình thanh toán…</small>;
  const qr = buildSepayQr(config, amount, code);
  if (!qr || failed === qr) return <small role="status">QR chưa khả dụng. Không chuyển khoản; vui lòng liên hệ đơn vị kiểm thử.</small>;

  return <div className="flex flex-col items-center gap-2 text-center">
    {config.mode === 'sandbox' ? (
      <strong className="text-sm">SePay Sandbox · Chỉ mô phỏng, không dùng ứng dụng ngân hàng để chuyển tiền thật.</strong>
    ) : (
      <strong className="text-sm">SePay Live · Chuyển tiền thật vào tài khoản demo. Chỉ thực hiện khi đã được nhóm kiểm thử cho phép.</strong>
    )}
    {config.mode === 'sandbox' || confirmed === qr ? (
      <>
        <img src={qr} alt="Mã VietQR thanh toán" referrerPolicy="no-referrer"
          className={imageClassName ?? 'w-48 max-w-full object-contain'} onError={() => setFailed(qr)} />
        <small>{config.bank} · {config.account}</small>
      </>
    ) : (
      <button type="button" className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
        onClick={() => setConfirmed(qr)}>Hiển thị QR chuyển tiền thật</button>
    )}
  </div>;
}
