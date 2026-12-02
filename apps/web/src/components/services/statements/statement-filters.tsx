import { transactionTypes } from '@/data/transaction-types';

type Props = {
  name: string;
  setName: (value: string) => void;
  type: string;
  setType: (value: string) => void;
};

export function StatementFilters({ name, setName, type, setType }: Props) {
  return (
    <div className="statement-fields">
      <label>Transaction name or merchant
        <input value={name} onChange={event => setName(event.target.value)} />
      </label>
      <label>Transaction type
        <select value={type} onChange={event => setType(event.target.value)}>
          <option value="">All types</option>
          {transactionTypes.map(item => (
            <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
