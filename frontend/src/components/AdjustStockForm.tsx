import { useState } from 'react';
import type { Product } from '../types';

interface Props {
  product: Product;
  onSave: (change: number, reason: string) => Promise<void>;
  onCancel: () => void;
}

export default function AdjustStockForm({ product, onSave, onCancel }: Props) {
  // Kept as text so a lone minus sign can be typed.
  const [change, setChange] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const amount = Number(change);
  const after = product.quantityOnHand + amount;
  const usableAmount = change !== '' && Number.isInteger(amount) && amount !== 0;
  const canSave = usableAmount && after >= 0 && reason.trim() !== '' && !saving;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    await onSave(amount, reason.trim());
    setSaving(false);
  }

  return (
    <form className="adjust-form" onSubmit={handleSubmit} aria-label={`Adjust stock of ${product.name}`}>
      <label>
        Change by
        <input type="number" step="1" required autoFocus value={change} onChange={(e) => setChange(e.target.value)} />
      </label>
      <label className="adjust-reason">
        Reason
        <input
          required
          value={reason}
          placeholder="e.g. Damaged, or stock count correction"
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button type="submit" className="btn small primary" disabled={!canSave}>Save adjustment</button>
      <button type="button" className="btn small" onClick={onCancel}>Cancel</button>
      {!usableAmount ? (
        <span className="order-effect">Use a minus sign to remove stock.</span>
      ) : after < 0 ? (
        <span className="order-effect short">Only {product.quantityOnHand} in stock to remove.</span>
      ) : (
        <span className="order-effect">Stock: {product.quantityOnHand} → {after}</span>
      )}
    </form>
  );
}
