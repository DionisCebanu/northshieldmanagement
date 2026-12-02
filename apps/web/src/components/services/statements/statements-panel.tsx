import { StatementPreferences } from './statement-preferences';
import { downloadStatement } from '@/services/statementPdfService';
import type { StatementDocument } from '@/services/statementPdfService';
import { fulfillStatement } from '@/services/statementService';
import { Shield } from 'lucide-react';
import { useState } from 'react';
import { useClient } from '@/contexts/client-context';
import { useCallSession } from '@/contexts/call-session-context';
import { useCustomerAuth } from '@/contexts/customer-auth-context';
import type { ClientWorkspace, Transaction } from '@/lib/banking-types';
import { getRegularStatement, calculateFee, isHistorical, validatePeriod, selectTransactions, getBalanceSnapshots, readRequests, saveRequest, resolveHistorical } from '@/services/statementService';
import type { DocumentType, Delivery, BalanceSnapshot } from '@/services/statementService';
import { StatementFilters } from './statement-filters';
import { StatementDelivery } from './statement-delivery';
import { StatementRequestHistory } from './statement-request-history';

export function StatementsPanel({ initialService }: { initialService: string }) {
  const { workspace } = useClient();
  const { session } = useCallSession();
  const { auth } = useCustomerAuth();
  if (!workspace) return <p>Select a customer.</p>;
  const customerId = workspace.client.id;
  const verified = ['connected', 'hold', 'consulting'].includes(session.status) &&
    session.customerId === customerId && auth.customerId === customerId &&
    auth.status === 'verified' && session.startedAt !== null &&
    auth.startedAt !== null && auth.startedAt >= session.startedAt;
  if (!verified) return <p>Authenticate the customer during the active call.</p>;
  if (initialService === 'Statement delivery preferences') return <StatementPreferences key={`${customerId}-${session.startedAt}`} workspace={workspace} />;
  return <CustomerStatements key={`${customerId}-${session.startedAt}-${initialService}`} workspace={workspace} initialService={initialService} />;
}

function CustomerStatements({ workspace, initialService }: { workspace: ClientWorkspace; initialService: string }) {
  const { reloadWorkspace } = useClient();
  const client = workspace.client;
  const [feeAccountId, setFeeAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [document, setDocument] = useState<DocumentType>(initialService === 'Proof of balance' ? 'balance' : initialService === 'Custom transaction report' ? 'custom' : 'regular');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [delivery, setDelivery] = useState<Delivery>('standard');
  const [hideAccountNumber, setHideAccountNumber] = useState(true);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [requests, setRequests] = useState(() => readRequests(client.id));
  const [preview, setPreview] = useState<{ rows: Transaction[]; balances: BalanceSnapshot[]; heading: string } | null>(null);
  const account = workspace.accounts.find(item => String(item.id) === accountId);
  // Check the entire requested period before enabling document actions.
  let periodError = '';
  let periodEligible = false;

  if (account && start && end) {
    try {
      validatePeriod(account, client.id, start, end);
      periodEligible = true;
    } catch (err) {
      periodError = err instanceof Error
        ? err.message
        : 'Unable to validate the requested period.';
    }
  }

  const historical = Boolean(start) && isHistorical(start);
  const method = historical && delivery === 'email' ? 'standard' : delivery;
  const fee = start ? calculateFee(start, method) : 0;
  const address = client.address;
  const destination = method === 'email' ? client.contact.email : [address.street, address.unit, address.city, address.province, address.postalCode, address.country].filter(Boolean).join(', ');

  function prepare() {
    if (!account) throw new Error('Select an account.');
    validatePeriod(account, client.id, start, end);
    if (historical) throw new Error('Historical documents require records department retrieval.');
    const regular = document === 'regular' ? getRegularStatement(account.id, start, end, workspace.transactions) : null;
    const rows = regular ? regular.rows : document === 'custom' ? selectTransactions(workspace.transactions, account.id, start, end, name, type) : [];
    const balances = regular ? regular.balances : document === 'balance' ? getBalanceSnapshots(account.id, start, end) : [];
    return { rows, balances, heading: `${client.firstName} ${client.lastName} — ${account.product.name} ••••${account.accountNumber.slice(-4)} — ${start} to ${end}` };
  }

  function makeDocument(data: NonNullable<typeof preview>): StatementDocument {
    const currency = account?.currency ?? 'CAD';
    return {
      heading: data.heading,
      accountNumber: account ? (hideAccountNumber ? `****${account.accountNumber.slice(-4)}` : account.accountNumber) : undefined,
      transitNumber: account?.transitNumber,
      title: document === 'regular' ? 'Account statement' : document === 'custom' ? 'Custom transaction report - available records only' : 'Proof of balance',
      opening: document === 'regular' ? `${data.balances[0].balance.toFixed(2)} ${currency}` : undefined,
      closing: document === 'regular' ? `${data.balances[1].balance.toFixed(2)} ${currency}` : undefined,
      rows: document === 'balance' ? data.balances.map(row => ({ date: row.date, description: 'Month-end balance', amount: '', balance: `${row.balance.toFixed(2)} ${currency}` })) : data.rows.map(row => ({ date: row.date.slice(0, 10), description: row.description, amount: `${row.amount.toFixed(2)} ${row.currency}`, balance: row.balanceAfter === undefined ? 'Unavailable' : `${row.balanceAfter.toFixed(2)} ${row.currency}` })),
    };
  }

  function showPreview() {
    setError('');
    setPreview(null);
    try { setPreview(prepare()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to prepare document.'); }
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!account) throw new Error('Select an account.');
      validatePeriod(account, client.id, start, end);
      if (!consent || !destination) throw new Error('Confirm destination and customer consent.');
      const snapshot = historical ? undefined : makeDocument(prepare());
      await saveRequest({ customerId: client.id, accountId: account.id, document, start, end, delivery: method, destination, fee, feeAccountId: Number(feeAccountId), hideAccountNumber, customerName: `${client.firstName} ${client.lastName}`, transactionName: name.trim(), transactionType: type, snapshot });
      setRequests(readRequests(client.id));
      setConsent(false);
      setMessage('Demo request recorded. Applicable fee posted to the selected account.');
      await reloadWorkspace();
    } catch (err) { setError(err instanceof Error ? err.message : 'Request failed.'); } finally { setBusy(false); }
  }

  return (
    <section className="statements-panel">
      <h2>Statements &amp; Documents</h2>
      <p className="statement-intro">Demo only — complete statement coverage for seeded deposit accounts: October–November 2026. Other periods may have partial records.</p>
      {initialService !== 'Document request history' && (
        <div className="statement-fields" onChange={event => { if (!(event.target instanceof HTMLInputElement && event.target.type === 'checkbox')) { setPreview(null); setConsent(false); } }}>
          <label>Account
            <select value={accountId} onChange={event => setAccountId(event.target.value)}>
              <option value="">Select account</option>
              {workspace.accounts.map(item => <option key={item.id} value={item.id}>{item.product.name} ••••{item.accountNumber.slice(-4)}</option>)}
            </select>
          </label>
          {account && (
            <div className="statement-account-information">
              <strong>Account opened</strong>
              <span>{account.dateOpened}</span>
              {account.dateClosed && (
                <span>Account closed: {account.dateClosed}</span>
              )}
            </div>
          )}
          <label>Document type
            <select value={document} onChange={event => setDocument(event.target.value as DocumentType)}>
              <option value="regular">Regular statement</option>
              <option value="custom">Custom transaction report</option>
              <option value="balance">Proof of balance</option>
            </select>
          </label>
          <label>Start date<input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
          <label>End date<input type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>
          {account && start && end && (
            <div
              className={`statement-period-information ${periodEligible ? 'statement-period-valid' : 'statement-period-invalid'}`}
              role="status"
            >
              <strong>{periodEligible ? 'Account period eligible' : 'Request not eligible'}</strong>
              {periodEligible ? (
                <span>The account was not joint during the requested period.</span>
              ) : (
                <span>{periodError}</span>
              )}
            </div>
          )}
          {document === 'custom' && <StatementFilters name={name} setName={setName} type={type} setType={setType} />}
          <StatementDelivery delivery={method} setDelivery={setDelivery} historical={historical} destination={destination} fee={fee} />
          {fee > 0 && (
            <label>Fee payment account (CAD)
              <select value={feeAccountId} onChange={event => setFeeAccountId(event.target.value)}>
                <option value="">Select account</option>
                {workspace.accounts.filter(item => item.status === 'ACTIVE' && item.currency === 'CAD' && ['CHEQUING', 'SAVINGS'].includes(item.product.category)).map(item => (
                  <option key={item.id} value={item.id}>{item.product.name} ••••{item.accountNumber.slice(-4)}</option>
                ))}
              </select>
            </label>
          )}
          <label className="statement-consent statement-privacy">
            <input type="checkbox" checked={hideAccountNumber} onChange={event => {
              setHideAccountNumber(event.target.checked);
              setConsent(false);
            }} />Hide full account number on document (show last four digits only).
          </label>
          <label className="statement-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} onClick={event => event.stopPropagation()} />Customer confirms destination, quoted fees and retrieval conditions.</label>
          <div className="statement-actions">
            <button onClick={showPreview} disabled={historical || !periodEligible}>Preview document</button>
            <button onClick={submit} disabled={!consent || busy || !periodEligible}>Submit demo request</button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {preview && (
        <section className="statement-print-document">
          <div className="statement-bank-brand"><Shield size={36} /><strong>NorthShield Bank</strong></div>
          <p className="statement-demo-label">Demonstration document</p>
          <p>{preview.heading}</p>
          <p>{document === 'custom' ? 'Custom transaction report — available records only' : document === 'regular' ? 'Account statement — demo' : 'Proof of balance'}</p>
          {document === 'regular' && (
            <p><strong>Opening balance: </strong>
              {preview.balances[0]?.balance.toFixed(2)} {account?.currency}
            </p>
          )}
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                {document !== 'balance' && <th>Amount</th>}
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              {preview.rows.map(row => (
                <tr key={row.id}>
                  <td>{row.date.slice(0, 10)}</td>
                  <td>{row.description}</td>
                  <td>{row.amount.toFixed(2)} {row.currency}</td>
                  <td>{row.balanceAfter === undefined
                    ? '—'
                    : `${row.balanceAfter.toFixed(2)} ${row.currency}`}</td>
                </tr>
              ))}
              {document === 'balance' && preview.balances.map(row => (
                <tr key={row.date}>
                  <td>{row.date}</td>
                  <td>Month-end balance</td>
                  <td>{row.balance.toFixed(2)} {account?.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {document === 'regular' && (
            <p><strong>Closing balance: </strong>
              {preview.balances[1]?.balance.toFixed(2)} {account?.currency}
            </p>
          )}
          {document === 'custom' && (
            <p>Balances include all posted activity, even transactions excluded by filters. — means unavailable.</p>
          )}
          <footer className="statement-document-footer">
            Account: {makeDocument(preview).accountNumber} · Transit: {account?.transitNumber}
          </footer>
          <button onClick={() => downloadStatement(makeDocument(preview), "northshield-statement.pdf")}>Download PDF</button>
          <button onClick={() => window.print()}>Print / Save as PDF</button>
        </section>
      )}
      <StatementRequestHistory requests={requests} fulfill={id => {
        try {
          fulfillStatement(client.id, id);
          setRequests(readRequests(client.id));
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Dispatch failed.');
        }
      }} resolve={async (id, found) => {
        try {
          await resolveHistorical(client.id, id, found);
          setRequests(readRequests(client.id));
          await reloadWorkspace();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Retrieval update failed.');
        }
      }} />
    </section>
  );
}
