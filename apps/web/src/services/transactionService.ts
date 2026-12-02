import { readStatementPostings } from './statementLedgerService';
import transactions from '@/data/transactions.json';
import snapshots from '@/data/statementBalanceSnapshots.json';
import { getAccountsByClientId, getAccountById } from '@/services/accountService';
import type { Transaction, ResolvedAccount } from '@/lib/banking-types';

// Calculate against the complete demo ledger before any UI filtering.
function withRunningBalances(items: Transaction[], account: ResolvedAccount): Transaction[] {
  const ordered = [...items].sort((a, b) =>
    a.date.localeCompare(b.date) || a.id - b.id
  );
  const anchor = snapshots.find(row =>
    row.accountId === account.id && row.date === '2026-09-30'
  );
  if (!anchor) return ordered;

  let cents = Math.round(anchor.balance * 100);
  return ordered.map(row => {
    if (row.date.slice(0, 10) <= anchor.date || row.status !== 'POSTED') {
      return row;
    }
    const balanceBefore = cents / 100;
    cents += Math.round(row.amount * 100);
    return { ...row, balanceBefore, balanceAfter: cents / 100 };
  });
}

function newestFirst(items: Transaction[]): Transaction[] {
  return [...items].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

function accountTransactions(account: ResolvedAccount): Transaction[] {
  const items = [...transactions, ...readStatementPostings().filter(row =>
    row.customerId === account.clientId
  )].filter(row => row.accountId === account.id);
  return withRunningBalances(items, account);
}

export async function getTransactionsByAccountId(accountId: number): Promise<Transaction[]> {
  const account = await getAccountById(accountId);
  return account ? newestFirst(accountTransactions(account)) : [];
}

export async function getTransactionsByClientId(clientId: number): Promise<Transaction[]> {
  const accounts = await getAccountsByClientId(clientId);
  return newestFirst(accounts.flatMap(accountTransactions));
}
