import { useState } from 'react';
import type { ClientWorkspace } from '@/lib/banking-types';
import { readPreferences, savePreference } from '@/services/statementPreferenceService';
import type { Preference } from '@/services/statementPreferenceService';

export function StatementPreferences({ workspace }: { workspace: ClientWorkspace }) {
  const [accountId, setAccountId] = useState('');
  const [preference, setPreference] = useState<Preference>('electronic');
  const [consent, setConsent] = useState(false);
  const [history, setHistory] = useState(() => readPreferences(workspace.client.id));
  const [message, setMessage] = useState('');
  const account = workspace.accounts.find(row => String(row.id) === accountId);
  const current = history.find(row => String(row.accountId) === accountId)?.preference;
  function save() {
    try {
      if (!account || !consent) throw new Error('Select account and confirm consent.');
      savePreference(workspace.client.id, account, preference);
      setHistory(readPreferences(workspace.client.id));
      setConsent(false);
      setMessage('Preference saved (demo).');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save.');
    }
  }
  return <section className="statements-panel">
    <h2>Statement delivery preferences</h2>
    <p>Applies to future periodic statements, not individual document requests.</p>
    <div className="statement-fields">
      <label>Account<select value={accountId} onChange={event => { setAccountId(event.target.value); setConsent(false); }}>
        <option value="">Select account</option>
        {workspace.accounts.filter(row => row.status === 'ACTIVE').map(row => <option key={row.id} value={row.id}>{row.product.name} ••••{row.accountNumber.slice(-4)}</option>)}
      </select></label>
      <p>Current preference: {current ?? 'Not configured'}</p>
      <label>New preference<select value={preference} onChange={event => { setPreference(event.target.value as Preference); setConsent(false); }}>
        <option value="electronic">Electronic statement</option><option value="paper">Paper statement</option>
      </select></label>
      <label className="statement-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />Customer consents to this change.</label>
      <div className="statement-actions"><button disabled={!account || !consent} onClick={save}>Save preference</button></div>
    </div>
    <p role="status">{message}</p>
    <h3>Preference history</h3>
    {history.map((row, index) => <p key={index}>Account ••••{workspace.accounts.find(account => account.id === row.accountId)?.accountNumber.slice(-4) ?? '—'}: {row.previous ?? 'Not configured'} → {row.preference} · {row.employee} · {row.at}</p>)}
  </section>;
}
