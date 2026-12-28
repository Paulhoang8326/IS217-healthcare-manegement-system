export type SepayQrConfig = {
  mode: 'sandbox' | 'live' | 'disabled';
  bank: string | null;
  account: string | null;
};

export function buildSepayQr(config: SepayQrConfig, amount: number, code: string): string | null {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^(?:APT-[A-Z0-9]{8}|DK[0-9]+|MR-[0-9]+|PR-[0-9]+)$/.test(code)) return null;
  const sandbox = config.mode === 'sandbox' && config.bank === 'MB' && config.account === '0000000001';
  const live = config.mode === 'live' && config.bank === 'BIDV' && typeof config.account === 'string' && /^96247[A-Z0-9]{1,14}$/.test(config.account);
  if ((!sandbox && !live) || !config.bank || !config.account) return null;
  const params = new URLSearchParams({ acc: config.account, bank: config.bank, amount: String(amount), des: code });
  return 'https://vietqr.app/img?' + params.toString();
}
