import { demoEmployee } from '@/config/employee-session';
import { validateOwnership } from './accountOwnershipService';
import type { ResolvedAccount } from '@/lib/banking-types';

export type Preference = 'electronic' | 'paper';
type Change = { accountId: number; previous: Preference | null; preference: Preference; employee: string; at: string };

export function readPreferences(customerId: number): Change[] {
  if (typeof window === 'undefined') return [];
  return JSON.parse(localStorage.getItem(`northshield-statement-preferences-${customerId}`) ?? '[]');
}

export function savePreference(customerId: number, account: ResolvedAccount, preference: Preference): void {
  const today = new Date().toISOString().slice(0, 10);
  validateOwnership(account, customerId, today, today);
  if (account.status !== 'ACTIVE') throw new Error('Select an active account.');
  const history = readPreferences(customerId);
  const previous = history.find(row => row.accountId === account.id)?.preference ?? null;
  if (previous === preference) return;
  history.unshift({ accountId: account.id, previous, preference, employee: demoEmployee.id, at: new Date().toISOString() });
  localStorage.setItem(`northshield-statement-preferences-${customerId}`, JSON.stringify(history));
}
