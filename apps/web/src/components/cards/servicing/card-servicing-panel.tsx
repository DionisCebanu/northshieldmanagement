import { useEffect, useState } from 'react';
import { useClient } from '@/contexts/client-context';
import { useCallSession } from '@/contexts/call-session-context';
import { useCustomerAuth } from '@/contexts/customer-auth-context';
import type { ResolvedCard } from '@/lib/banking-types';
import { activateCard, readCardProfile, requestCreditIncrease, updateDebitLimits } from '@/services/cardServicingService';
import { CardActivation } from './card-activation';
import { CreditLimitIncrease } from './credit-limit-increase';
import { DebitCardLimits } from './debit-card-limits';
import { CardServicingHistory } from './card-servicing-history';

export function CardServicingPanel({ card }: { card: ResolvedCard }) {
  const { reloadWorkspace } = useClient();
  const { session } = useCallSession();
  const { auth } = useCustomerAuth();
  const [profile, setProfile] = useState<ReturnType<typeof readCardProfile> | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const verified = (
    ['connected', 'hold', 'consulting'].includes(session.status) &&
    session.customerId === card.clientId &&
    auth.customerId === card.clientId &&
    auth.status === 'verified' &&
    session.startedAt !== null &&
    auth.startedAt !== null &&
    auth.startedAt >= session.startedAt
  );

  useEffect(() => {
    setProfile(readCardProfile(card));
    const timer = window.setInterval(() => {
      setProfile(readCardProfile(card));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [card]);

  useEffect(() => {
    setConfirmed(false);
  }, [verified, session.startedAt]);

  async function submit(action: () => Promise<string>) {
    if (!verified || !confirmed || busy) {
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await action();
      setProfile(readCardProfile(card));
      setConfirmed(false);
      setMessage(result);
      await reloadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return null;
  }

  if (!verified) {
    return <p className="card-servicing-notice">Verify the selected customer on the active call to use additional card services.</p>;
  }

  const disabled = !confirmed || busy;
  const limits = profile.temporary ?? profile.permanent;

  return (
    <section className="card-servicing-panel">
      <h2>Additional card services</h2>
      {(card.status === 'ACTIVE' || card.status === 'PENDING_ACTIVATION') && (
        <label className="card-servicing-confirmation">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          Customer confirms and consents to the requested action.
        </label>
      )}
      {card.status === 'PENDING_ACTIVATION' && (
        <CardActivation disabled={disabled} onActivate={() => submit(async () => {
          await activateCard(card);
          return 'Card activated.';
        })} />
      )}
      {card.status === 'ACTIVE' && card.cardType === 'CREDIT' && (
        <CreditLimitIncrease currentLimit={card.creditLimit} currency={card.currency} disabled={disabled}
          onSubmit={(limit, income, employment) => submit(() => requestCreditIncrease(card, limit, income, employment))} />
      )}
      {card.status === 'ACTIVE' && card.cardType === 'DEBIT' && (
        <>
          <p>Current daily limits ({card.currency}): ATM {limits.atm} · Store {limits.inStore} · Online {limits.online}</p>
          {profile.expiresAt && <p>Temporary limits expire: {new Date(profile.expiresAt).toLocaleString()}</p>}
          <DebitCardLimits key={`${limits.atm}-${limits.inStore}-${limits.online}-${profile.expiresAt}`} limits={limits} disabled={disabled}
            onSubmit={(next, hours) => submit(async () => {
              await updateDebitLimits(card, next, hours);
              return 'Debit limits updated.';
            })} />
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="filter-error">{error}</p>}
      <CardServicingHistory records={profile.history} />
    </section>
  );
}
