import { useEffect, useState } from 'react';
import { getMyAccount } from '../services/accountService';
import { getAdministratorMe } from '../services/profileService';

interface AccountName {
  accountId: number;
  fullName: string;
}

type HeaderAccount = AccountName & { roleName: string };
const nameSaved = 'account-name-saved';

export function notifyAccountNameSaved({ accountId, fullName }: AccountName) {
  window.dispatchEvent(new CustomEvent<AccountName>(nameSaved, { detail: { accountId, fullName } }));
}

export function useHeaderAccount() {
  const [user, setUser] = useState<HeaderAccount | null>(null);

  useEffect(() => {
    let active = true;
    let renamed = false;
    const current: Promise<HeaderAccount | null> = getMyAccount().catch(error => {
      console.error('Error fetching user for header:', error);
      return null;
    });

    const load = async () => {
      const account = await current;
      if (!active || !account) return;
      let fullName = account.fullName;
      if (account.roleName === 'ADMIN' || account.roleName === 'ROLE_ADMIN') {
        // QUIRK-NEW: /accounts/me omits the administrator profile.
        const profile = await getAdministratorMe().catch(() => null);
        if (profile?.accountId === account.accountId && profile?.fullName) {
          fullName = profile.fullName;
        }
      }
      if (active && !renamed) setUser({ ...account, fullName });
    };

    const onNameSaved = async (event: Event) => {
      const { accountId, fullName } = (event as CustomEvent<AccountName>).detail;
      const account = await current;
      if (!active || !account || account.accountId !== accountId) return;
      // A delayed profile response must not overwrite a successful edit.
      renamed = true;
      setUser({ ...account, fullName });
    };

    window.addEventListener(nameSaved, onNameSaved);
    void load();
    return () => {
      active = false;
      window.removeEventListener(nameSaved, onNameSaved);
    };
  }, []);

  return user;
}
