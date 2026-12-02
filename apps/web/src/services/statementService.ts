import type { StatementDocument } from './statementPdfService';
import { getAccountById } from './accountService';
import { postStatementEntry, readStatementPostings } from './statementLedgerService';
import archive from '@/data/statementArchive.json';
import settings from '@/data/statementSettings.json';
import snapshots from '@/data/statementBalanceSnapshots.json';
import { validateOwnership } from './accountOwnershipService';
import { demoEmployee } from '@/config/employee-session';
import type { ResolvedAccount, Transaction } from '@/lib/banking-types';

export type DocumentType = 'regular' | 'custom' | 'balance';
export type Delivery = 'email' | 'standard' | 'express';
export type BalanceSnapshot = { accountId: number; date: string; balance: number };
export type StatementRequest = {
  id: string;
  customerId: number;
  accountId: number;
  document: DocumentType;
  start: string;
  end: string;
  delivery: Delivery;
  destination: string;
  fee: number;
  refund: number;
  snapshot?: StatementDocument;
  hideAccountNumber?: boolean;
  customerName?: string;
  transactionName?: string;
  transactionType?: string;
  retrievalAt?: string;
  retrievalBy?: string;
  fulfilledAt?: string;
  fulfilledBy?: string;
  feeAccountId?: number;
  status: string;
  employee: string;
  createdAt: string;
  updatedAt: string;
};

export function isHistorical(start: string): boolean {
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - settings.retentionYears);
  return start < cutoff.toISOString().slice(0, 10);
}

export function calculateFee(start: string, delivery: Delivery): number {
  return (isHistorical(start) ? settings.historicalRetrievalFee : 0) +
    (delivery === 'express' ? settings.expressFee : 0);
}

export function validatePeriod(account: ResolvedAccount, customerId: number, start: string, end: string): void {
  if (!start || !end || start > end || end > new Date().toISOString().slice(0, 10)) {
    throw new Error('Select a valid period ending no later than today.');
  }
  validateOwnership(account, customerId, start, end);
}

export function selectTransactions(transactions: Transaction[], accountId: number, start: string, end: string, name: string, type: string): Transaction[] {
  const query = name.trim().toLowerCase();
  return transactions.filter(item => {
    const date = item.date.slice(0, 10);
    const matchesName = `${item.description} ${item.merchant ?? ''}`.toLowerCase().includes(query);
    return item.accountId === accountId && item.status === 'POSTED' &&
      date >= start && date <= end && matchesName && (!type || item.type === type);
  }).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

// Require an explicit snapshot for every requested month-end.
export function getBalanceSnapshots(accountId: number, start: string, end: string): BalanceSnapshot[] {
  const records = (snapshots as BalanceSnapshot[]).filter(item =>
    item.accountId === accountId && item.date >= start && item.date <= end
  );
  const expected: string[] = [];
  const month = new Date(`${start.slice(0, 7)}-01T00:00:00Z`);
  while (month.toISOString().slice(0, 10) <= end) {
    const last = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
    const date = last.toISOString().slice(0, 10);
    if (date >= start && date <= end) expected.push(date);
    month.setUTCMonth(month.getUTCMonth() + 1);
  }
  if (!expected.length || expected.some(date => !records.some(row => row.date === date))) {
    throw new Error('Verified month-end balance snapshots are unavailable for the full period.');
  }
  return records.filter(row => expected.includes(row.date)).sort((a, b) => a.date.localeCompare(b.date));
}

function key(customerId: number): string {
  return `northshield-statement-requests-${customerId}`;
}

export function readRequests(customerId: number): StatementRequest[] {
  if (typeof window === 'undefined') return [];
  return JSON.parse(window.localStorage.getItem(key(customerId)) ?? '[]') as StatementRequest[];
}

export async function saveRequest(input: Omit<StatementRequest, 'id' | 'refund' | 'status' | 'employee' | 'createdAt' | 'updatedAt'>): Promise<void> {
  if (!isHistorical(input.start) && !input.snapshot) throw new Error('Document snapshot required.');
  if (isHistorical(input.start) && input.delivery === 'email') {
    throw new Error('Historical requests require physical mail.');
  }
  const account = await getAccountById(input.accountId);
  if (!account) throw new Error('Account not found.');
  validatePeriod(account, input.customerId, input.start, input.end);
  const fee = calculateFee(input.start, input.delivery);
  if (fee > 0) {
    const payer = await getAccountById(input.feeAccountId ?? 0);
    if (!payer || payer.clientId !== input.customerId ||
        payer.status !== 'ACTIVE' || payer.currency !== 'CAD' ||
        !['CHEQUING', 'SAVINGS'].includes(payer.product.category) || payer.balance < fee) {
      throw new Error('Select an eligible CAD account with sufficient funds.');
    }
    validateOwnership(payer, input.customerId, new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10));
  }
  const now = new Date().toISOString();
  const request: StatementRequest = {
    ...input,
    id: crypto.randomUUID(),
    fee: calculateFee(input.start, input.delivery),
    refund: 0,
    status: isHistorical(input.start) ? 'Pending retrieval' : 'Submitted',
    employee: demoEmployee.id,
    createdAt: now,
    updatedAt: now,
  };
  if (fee > 0) {
    postStatementEntry(input.customerId, input.feeAccountId!, request.id, -fee, 'fee');
  }
  window.localStorage.setItem(key(input.customerId), JSON.stringify([request, ...readRequests(input.customerId)]));
}

export async function resolveHistorical(customerId: number, id: string, found: boolean): Promise<void> {
  const requests = readRequests(customerId);
  const request = requests.find(item => item.id === id);
  if (!request || request.status !== 'Pending retrieval') throw new Error('Request is not pending retrieval.');
  const account = await getAccountById(request.accountId);
  if (!account) throw new Error('Account not found.');
  validatePeriod(account, customerId, request.start, request.end);

  // Only exact archived periods are supported in this demo.
  const record = archive.find(row =>
    row.customerId === customerId && row.accountId === account.id &&
    row.start === request.start && row.end === request.end
  );
  // A completed search without a matching archive automatically refunds the fee.
  found = found && Boolean(record);
  if (found && record) {
    let cents = Math.round(record.opening * 100);
    const money = (value: number) => `${value.toFixed(2)} ${account.currency}`;
    const rows = record.rows.map(row => {
      cents += Math.round(row.amount * 100);
      return { ...row, balance: money(cents / 100) };
    });
    if (cents !== Math.round(record.closing * 100)) {
      throw new Error('Archived ledger does not reconcile.');
    }
    const filtered = rows.filter(row =>
      row.description.toLowerCase().includes((request.transactionName ?? '').toLowerCase()) &&
      (!request.transactionType || row.type === request.transactionType)
    );
    request.snapshot = {
      title: request.document === 'balance' ? 'Proof of balance' :
        request.document === 'custom' ? 'Custom transaction report' : 'Account statement',
      heading: `${request.customerName ?? 'Customer'} | ${account.product.name} | ${request.start} to ${request.end}`,
      accountNumber: request.hideAccountNumber === false ? account.accountNumber : `****${account.accountNumber.slice(-4)}`,
      transitNumber: account.transitNumber,
      opening: request.document === 'regular' ? money(record.opening) : undefined,
      closing: request.document === 'regular' ? money(record.closing) : undefined,
      rows: request.document === 'balance' ? [{ date: record.end, description: 'Month-end balance', amount: '', balance: money(record.closing) }] :
        (request.document === 'custom' ? filtered : rows).map(row => ({
          date: row.date, description: row.description, amount: money(row.amount), balance: row.balance
        })),
    };
  }
  request.retrievalAt = new Date().toISOString();
  request.retrievalBy = demoEmployee.id;
  const debit = readStatementPostings().find(entry =>
    entry.requestId === id && entry.customerId === customerId && entry.kind === 'fee'
  );
  if (!found && debit) {
    postStatementEntry(customerId, debit.accountId, id, -debit.amount, 'refund');
  }
  request.status = found ? 'Ready for delivery' : debit ? 'Refunded' : 'Not found — no fee posted';
  request.refund = !found && debit ? -debit.amount : 0;
  request.updatedAt = new Date().toISOString();
  window.localStorage.setItem(key(customerId), JSON.stringify(requests));
}

// Calculate a statement for any date range inside a complete demo ledger.
export function getRegularStatement(
  accountId: number,
  start: string,
  end: string,
  transactions: Transaction[]
) {
  const records = (snapshots as (BalanceSnapshot & {
    completeLedger?: boolean;
  })[]).filter(row => row.accountId === accountId);

  const openingAnchor = records.find(row => row.date === '2026-09-30');
  const october = records.find(row => row.date === '2026-10-31');
  const closingAnchor = records.find(row => row.date === '2026-11-30');

  if (
    start < '2026-10-01' ||
    end > '2026-11-30' ||
    start > end ||
    !openingAnchor ||
    !october?.completeLedger ||
    !closingAnchor?.completeLedger
  ) {
    throw new Error(
      'Complete demo ledger available for eligible accounts from October 1 to November 30, 2026.'
    );
  }

  const ledger = selectTransactions(
    transactions, accountId, '2026-10-01', '2026-11-30', '', ''
  );

  // Work in cents to avoid floating-point rounding errors.
  function balanceAt(date: string): number {
    let cents = Math.round(openingAnchor!.balance * 100);

    for (const row of ledger) {
      if (row.date.slice(0, 10) <= date) {
        cents += Math.round(row.amount * 100);
      }
    }

    return cents / 100;
  }

  if (
    balanceAt(october.date) !== october.balance ||
    balanceAt(closingAnchor.date) !== closingAnchor.balance
  ) {
    throw new Error('Statement balances do not reconcile. Manual review required.');
  }

  const previousDay = new Date(`${start}T00:00:00Z`);
  previousDay.setUTCDate(previousDay.getUTCDate() - 1);
  const openingDate = previousDay.toISOString().slice(0, 10);

  const rows = selectTransactions(
    ledger, accountId, start, end, '', ''
  );

  return {
    rows,
    balances: [
      { accountId, date: openingDate, balance: balanceAt(openingDate) },
      { accountId, date: end, balance: balanceAt(end) },
    ],
  };
}

// Fulfillment is explicitly simulated; no email or postal provider is called.
export function fulfillStatement(customerId: number, id: string): void {
  const requests = readRequests(customerId);
  const request = requests.find(row => row.id === id);
  if (!request || !['Submitted', 'Ready for delivery'].includes(request.status) || !request.snapshot) {
    throw new Error('A verified document is required before dispatch.');
  }
  request.status = request.delivery === 'email' ? 'Sent by email (demo)' : 'Mailed (demo)';
  request.fulfilledAt = new Date().toISOString();
  request.fulfilledBy = demoEmployee.id;
  request.updatedAt = request.fulfilledAt;
  localStorage.setItem(key(customerId), JSON.stringify(requests));
}
