import type { Delivery } from '@/services/statementService';

type Props = {
  delivery: Delivery;
  setDelivery: (value: Delivery) => void;
  historical: boolean;
  destination: string;
  fee: number;
};

export function StatementDelivery({ delivery, setDelivery, historical, destination, fee }: Props) {
  return (
    <div className="statement-delivery-card">
      <label>Delivery method
        <select value={delivery} onChange={event => setDelivery(event.target.value as Delivery)}>
          <option value="email" disabled={historical}>Secure email link — free</option>
          <option value="standard">Standard mail — 5–7 business days</option>
          <option value="express">Express mail — 3 business days / $10</option>
        </select>
      </label>
      <p>Registered destination: {destination}</p>
      <p className="statement-fee">Quoted fee: ${fee.toFixed(2)} CAD</p>
      {historical && <div className="statement-archive-notice"><strong>Historical retrieval — $25</strong><p>Best effort only. Delivery begins after retrieval. Full fee refundable if not found.</p></div>}
    </div>
  );
}
