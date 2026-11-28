export function CardActivation({ disabled, onActivate }: {
  disabled: boolean;
  onActivate: () => void;
}) {
  return (
    <div className="card-servicing-form">
      <h3>Activate card</h3>
      <p>Confirm that the customer has received the card before activation.</p>
      <button type="button" className="button-primary" disabled={disabled} onClick={onActivate}>
        Activate card
      </button>
    </div>
  );
}
