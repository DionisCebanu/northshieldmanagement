import type { ServicingRecord } from '@/services/cardServicingService';

export function CardServicingHistory({ records }: { records: ServicingRecord[] }) {
  return (
    <div className="card-servicing-history">
      <h3>Servicing history</h3>
      {records.length === 0 && <p>No servicing records.</p>}
      {records.map(record => (
        <article className="card-servicing-history-record" key={record.id}>
          <strong>{record.action}</strong>
          <p>{record.details}</p>
          <small>{new Date(record.date).toLocaleString()} · {record.employee}</small>
        </article>
      ))}
    </div>
  );
}
