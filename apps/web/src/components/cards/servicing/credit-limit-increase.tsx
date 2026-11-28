import { useState } from 'react';

export function CreditLimitIncrease({ currentLimit, currency, disabled, onSubmit }: {
  currentLimit: number;
  currency: string;
  disabled: boolean;
  onSubmit: (limit: number, income: number, employment: string) => void;
}) {
  const [limit, setLimit] = useState('');
  const [income, setIncome] = useState('');
  const [employment, setEmployment] = useState('');

  return (
    <form className="card-servicing-form" onSubmit={event => {
      event.preventDefault();
      onSubmit(Number(limit), Number(income), employment);
    }}>
      <h3>Credit limit increase</h3>
      <p>Current limit: {currentLimit} {currency}. Demo decision only.</p>
      <label>Requested limit ({currency})
        <input type="number" required min={currentLimit + 1} max={50000} value={limit} onChange={event => setLimit(event.target.value)} />
      </label>
      <label>Annual income ({currency})
        <input type="number" required min={1} value={income} onChange={event => setIncome(event.target.value)} />
      </label>
      <label>Employment status
        <select required value={employment} onChange={event => setEmployment(event.target.value)}>
          <option value="">Select status</option>
          <option>Employed</option>
          <option>Self-employed</option>
          <option>Retired</option>
          <option>Other</option>
        </select>
      </label>
      <button className="button-primary" disabled={disabled}>Submit application</button>
    </form>
  );
}
