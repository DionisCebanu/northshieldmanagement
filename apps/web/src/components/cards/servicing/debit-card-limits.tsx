import { useState } from 'react';
import defaults from '@/data/cardServicing.json';
import type { DebitLimits } from '@/services/cardServicingService';

export function DebitCardLimits({ limits, disabled, onSubmit }: {
  limits: DebitLimits;
  disabled: boolean;
  onSubmit: (limits: DebitLimits, hours: number) => void;
}) {
  const [atm, setAtm] = useState(String(limits.atm));
  const [inStore, setInStore] = useState(String(limits.inStore));
  const [online, setOnline] = useState(String(limits.online));
  const [hours, setHours] = useState('0');

  return (
    <form className="card-servicing-form" onSubmit={event => {
      event.preventDefault();
      onSubmit({ atm: Number(atm), inStore: Number(inStore), online: Number(online) }, Number(hours));
    }}>
      <h3>Debit card daily limits</h3>
      <label>ATM withdrawal (max {defaults.maximumLimits.atm})
        <input required type="number" min={0} max={defaults.maximumLimits.atm} value={atm} onChange={event => setAtm(event.target.value)} />
      </label>
      <label>In-store purchases (max {defaults.maximumLimits.inStore})
        <input required type="number" min={0} max={defaults.maximumLimits.inStore} value={inStore} onChange={event => setInStore(event.target.value)} />
      </label>
      <label>Online purchases (max {defaults.maximumLimits.online})
        <input required type="number" min={0} max={defaults.maximumLimits.online} value={online} onChange={event => setOnline(event.target.value)} />
      </label>
      <label>Duration
        <select value={hours} onChange={event => setHours(event.target.value)}>
          <option value="0">Permanent</option>
          <option value="24">24 hours</option>
          <option value="48">48 hours</option>
          <option value="168">7 days</option>
        </select>
      </label>
      <button className="button-primary" disabled={disabled}>Save limits</button>
    </form>
  );
}
