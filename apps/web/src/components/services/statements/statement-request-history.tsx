import { downloadStatement } from '@/services/statementPdfService';
import type { StatementRequest } from '@/services/statementService';

type Props = {
  requests: StatementRequest[];
  fulfill: (id: string) => void;
  resolve: (id: string, found: boolean) => void;
};

export function StatementRequestHistory({ requests, resolve, fulfill }: Props) {
  return (
    <section className="statement-history">
      <h3>Document request history</h3>
      {requests.length === 0 && <p>No requests yet.</p>}
      {requests.map(request => (
        <article className="statement-history-record" key={request.id}>
          <strong>{request.document} — {request.status}</strong>
          <p>{request.start} to {request.end} · {request.delivery}</p>
          <p>Quoted fee: ${request.fee} · Refund posted: ${request.refund}</p>
          <p>{request.employee} · {request.createdAt}</p>
          <p>Destination: {request.destination}</p>
          {request.fulfilledAt && <p>Dispatched (demo): {request.fulfilledAt} · {request.fulfilledBy}</p>}
          <div className="statement-actions">
            {request.snapshot && <button onClick={() => downloadStatement(request.snapshot!, `northshield-${request.id}.pdf`)}>Download original PDF</button>}
            {request.snapshot && ['Submitted', 'Ready for delivery'].includes(request.status) && <button onClick={() => fulfill(request.id)}>Simulate dispatch</button>}
          </div>
          {!request.snapshot && <p>{request.status === 'Pending retrieval' ? 'Awaiting Demo Records Department review.' : 'No stored document available.'}</p>}
          {request.retrievalAt && <p>Records review: {request.retrievalAt} · {request.retrievalBy}</p>}
          {request.status === 'Pending retrieval' && (
            <div className="statement-actions">
              <button onClick={() => resolve(request.id, true)}>Demo: retrieve archived records</button>

            </div>
          )}
        </article>
      ))}
    </section>
  );
}
