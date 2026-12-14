// Confirms that a form saved. It stays until dismissed or until the next save.
export default function SuccessMessage({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  if (!message) return null;
  return (
    <div className="success-banner" role="status">
      <span>✓ {message}</span>
      <button type="button" className="success-dismiss" onClick={onDismiss} aria-label="Dismiss message">×</button>
    </div>
  );
}
