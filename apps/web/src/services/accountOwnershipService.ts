import history from '@/data/accountOwnershipHistory.json';
import type { ResolvedAccount } from '@/lib/banking-types';

export function validateOwnership(
  account: ResolvedAccount,
  customerId: number,
  start: string,
  end: string
): void {
  if (account.clientId !== customerId) {
    throw new Error('Account ownership mismatch.');
  }
  if (start < account.dateOpened || (account.dateClosed && end > account.dateClosed)) {
    throw new Error('Period is outside the account lifecycle.');
  }
  const records = history.filter(item => item.accountId === account.id);
  const eligible = records.some(item =>
    item.customerId === customerId &&
    item.ownership === 'personal' &&
    item.start <= start &&
    (!item.end || item.end >= end)
  );
  const conflict = records.some(item =>
    item.start <= end && (!item.end || item.end >= start) &&
    (item.customerId !== customerId || item.ownership !== 'personal')
  );
  if (!eligible || conflict) {
    throw new Error('Historical personal ownership cannot be verified. Manual review required.');
  }
}
