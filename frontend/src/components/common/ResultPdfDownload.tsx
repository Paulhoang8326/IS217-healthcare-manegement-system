import { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../services/api';

export default function ResultPdfDownload({ endpoint, filename }: { endpoint: string; filename: string }) {
  const [downloading, setDownloading] = useState(false);

  const download = async () => {
    setDownloading(true);
    try {
      const pdf = await api.get<Blob, Blob>(endpoint, { responseType: 'blob' });
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      toast.error(status === 404 ? 'Kết quả này chưa có tệp PDF.' : 'Không thể tải tệp PDF kết quả.');
    } finally {
      setDownloading(false);
    }
  };

  return <button type="button" disabled={downloading} onClick={download}
    className="mt-4 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-bold text-emerald-800 disabled:opacity-50">
    {downloading ? 'Đang tải PDF…' : 'Tải PDF kết quả'}
  </button>;
}
