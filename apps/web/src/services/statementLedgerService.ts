import seed from '@/data/transactions.json';
import type { Transaction } from '@/lib/banking-types';

// A single stored journal drives both balances and transaction history.
export type StatementPosting = Transaction & {
  requestId: string;
  customerId: number;
  kind: 'fee' | 'refund';
};

const storageKey = 'northshield:statement:ledger';

export function readStatementPostings(): StatementPosting[] {
  if (typeof window === 'undefined') {
    return [];
  }
  return JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
}

export function postStatementEntry(
  customerId: number,
  accountId: number,
  requestId: string,
  amount: number,
  kind: 'fee' | 'refund'
): void {
  const entries = readStatementPostings();
  if (entries.some(entry => entry.requestId === requestId && entry.kind === kind)) {
    return;
  }
  const id = Math.max(0, ...seed.map(row => row.id), ...entries.map(row => row.id)) + 1;
  entries.push({
    id,
    accountId,
    customerId,
    requestId,
    kind,
    date: new Date().toISOString(),
    amount,
    currency: 'CAD',
    type: kind === 'fee' ? 'STATEMENT_FEE' : 'STATEMENT_REFUND',
    description: kind === 'fee' ? 'Statement service fee' : 'Statement service refund',
    merchant: null,
    status: 'POSTED',
    fraud: false,
  });
  window.localStorage.setItem(storageKey, JSON.stringify(entries));
}
