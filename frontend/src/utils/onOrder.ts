import type { PurchaseOrder } from '../types';

export interface OnOrder {
  ordered: number;
  draft: number;
}

// Units of each product still to arrive. Drafts are counted separately: they haven't been sent to
// the supplier, but raising another one for the same product would still double up.
export function onOrderByProduct(purchaseOrders: PurchaseOrder[]): Map<number, OnOrder> {
  const totals = new Map<number, OnOrder>();
  for (const po of purchaseOrders) {
    if (po.status !== 'Ordered' && po.status !== 'Draft') continue;
    for (const item of po.items) {
      const outstanding = item.orderedQuantity - item.receivedQuantity;
      if (outstanding <= 0) continue;
      const total = totals.get(item.productId) ?? { ordered: 0, draft: 0 };
      if (po.status === 'Ordered') total.ordered += outstanding;
      else total.draft += outstanding;
      totals.set(item.productId, total);
    }
  }
  return totals;
}
