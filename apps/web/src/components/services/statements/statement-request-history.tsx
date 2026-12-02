import type { StatementRequest } from '@/services/statementService';

type Props = {
  requests: StatementRequest[];
  resolve: (id: string, found: boolean) => void;
};

export function StatementRequestHistory({ requests, resolve }: Props) {
  return (
    <section className="statement-history">
      <h3>Document request history</h3>
      {requests.length === 0 && <p>No requests yet.</p>}
      {requests.map(request => (
        <article className="statement-history-record" key={request.id}>
          <strong>{request.document} — {request.status}</strong>
          <p>{request.start} to {request.end} · {request.delivery}</p>
          <p>Quoted fee: ${request.fee} · Refund due: ${request.refund}</p>
          <p>{request.employee} · {request.createdAt}</p>
          {request.status === 'Pending retrieval' && (
            <div className="statement-actions">
              <button onClick={() => resolve(request.id, true)}>Demo: records found</button>
              <button onClick={() => resolve(request.id, false)}>Demo: records not found</button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
