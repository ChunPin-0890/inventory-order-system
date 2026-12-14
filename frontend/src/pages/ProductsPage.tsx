import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adjustStock,
  createProduct,
  deactivateProduct,
  getProducts,
  reactivateProduct,
} from '../api/products';
import { createCategory, getCategories } from '../api/categories';
import { generateProductDescription, suggestPrice, type PriceSuggestion } from '../api/ai';
import { getStockMovements } from '../api/stockMovements';
import { getPurchaseOrders } from '../api/purchaseOrders';
import { onOrderByProduct, type OnOrder } from '../utils/onOrder';
import type { Category, CreateProductRequest, Product, StockMovement } from '../types';
import { useAuth } from '../auth/AuthContext';
import SuccessMessage from '../components/SuccessMessage';
import AdjustStockForm from '../components/AdjustStockForm';

function emptyForm(categoryId: number): CreateProductRequest {
  return {
    sku: '',
    name: '',
    description: '',
    categoryId,
    unitPrice: 0,
    quantityOnHand: 0,
    reorderThreshold: 10,
  };
}

// The schema has no explicit "max stock" field, so the stock-level bar treats
// 3x the reorder threshold as an implicit healthy ceiling — a display heuristic,
// not a stored value. Thresholds (10%/30% of that ceiling) mirror the Figma spec.
function stockLevel(quantityOnHand: number, reorderThreshold: number) {
  const max = Math.max(reorderThreshold * 3, 1);
  const pct = Math.min(100, (quantityOnHand / max) * 100);
  if (quantityOnHand === 0 || pct < 10) return { pct, label: 'Critical', className: 'critical' };
  if (pct < 30) return { pct, label: 'Low', className: 'low' };
  return { pct, label: 'Healthy', className: 'healthy' };
}

const STOCK_BAR_COLOR: Record<string, string> = {
  critical: '#e05252',
  low: '#f5a623',
  healthy: '#3dd68c',
};

// Same sign rules as the Stock Movements page: StockOut/StockIn store a positive
// quantity, so the sign comes from the type, not the number.
function formatMovementQuantity(m: StockMovement): { text: string; color: string } {
  if (m.type === 'StockOut') return { text: `−${m.quantity}`, color: '#e05252' };
  if (m.type === 'StockIn') return { text: `+${m.quantity}`, color: '#3dd68c' };
  return { text: m.quantity > 0 ? `+${m.quantity}` : `${m.quantity}`, color: '#60a5fa' };
}

// Inline detail strip shown under an expanded product row. Mounted only while the
// row is open, so the last-movement lookup happens on expand rather than for every row.
function ProductDetailPanel({ product }: { product: Product }) {
  const [lastMovement, setLastMovement] = useState<StockMovement | null>(null);
  const [loadingMovement, setLoadingMovement] = useState(true);
  const level = stockLevel(product.quantityOnHand, product.reorderThreshold);

  useEffect(() => {
    let cancelled = false;
    // The API returns newest first, so the first item is the last movement.
    getStockMovements({ productId: product.id })
      .then((data) => {
        if (!cancelled) setLastMovement(data[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setLastMovement(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingMovement(false);
      });
    return () => {
      cancelled = true;
    };
  }, [product.id]);

  const { quantityOnHand, reorderThreshold } = product;
  // Scale the bar so the reorder tick and the fill both stay on the track with some headroom.
  const scaleMax = Math.max(quantityOnHand, reorderThreshold, 1) * 1.5;
  const fillPct = (quantityOnHand / scaleMax) * 100;
  const tickPct = (reorderThreshold / scaleMax) * 100;
  const diff = quantityOnHand - reorderThreshold;
  const reorderCaption =
    diff > 0 ? `${diff} above reorder point` : diff < 0 ? `${-diff} below reorder point` : 'At reorder point';
  const movementQty = lastMovement ? formatMovementQuantity(lastMovement) : null;

  return (
    <div className="detail-panel">
      <div>
        <div className="detail-label">Description</div>
        <div>{product.description || <span className="minisub">No description</span>}</div>
      </div>
      <div>
        <div className="detail-label">Stock vs reorder ({reorderThreshold})</div>
        <div
          className="reorder-track"
          role="img"
          aria-label={`${quantityOnHand} on hand, reorder point ${reorderThreshold}`}
        >
          <div
            className="reorder-fill"
            style={{ width: `${fillPct}%`, background: STOCK_BAR_COLOR[level.className] }}
          />
          {reorderThreshold > 0 && <div className="reorder-tick" style={{ left: `${tickPct}%` }} />}
        </div>
        <div className="minisub">{reorderCaption}</div>
      </div>
      <div>
        <div className="detail-label">Last movement</div>
        {loadingMovement ? (
          <span className="minisub">Loading…</span>
        ) : lastMovement && movementQty ? (
          <>
            <div>
              {lastMovement.reason || lastMovement.type}{' '}
              <span className="mono" style={{ fontWeight: 600, color: movementQty.color }}>{movementQty.text}</span>
            </div>
            <div className="minisub">
              {new Date(lastMovement.createdAt).toLocaleString(undefined, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </div>
          </>
        ) : (
          <span className="minisub">No movements recorded.</span>
        )}
      </div>
    </div>
  );
}

export default function ProductsPage() {
  const { isAuthenticated, isAdmin } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [adjustingId, setAdjustingId] = useState<number | null>(null);
  const [form, setForm] = useState<CreateProductRequest>(emptyForm(0));
  const [showForm, setShowForm] = useState(false);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [generatingDescription, setGeneratingDescription] = useState(false);
  const [suggestingPrice, setSuggestingPrice] = useState(false);
  // Remembers which inputs the suggestion was made for, so it hides once they change.
  const [priceSuggestion, setPriceSuggestion] = useState<(PriceSuggestion & { inputs: string }) | null>(null);
  // One row open at a time: opening another row closes the current one.
  const [expandedId, setExpandedId] = useState<number | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const [productList, categoryList] = await Promise.all([
        getProducts({ includeInactive: isAdmin && showInactive }),
        getCategories(),
      ]);
      setProducts(productList);
      setCategories(categoryList);
      setForm((f) => (f.categoryId ? f : { ...f, categoryId: categoryList[0]?.id ?? 0 }));
      setError(null);
    } catch {
      setError('Could not reach the API. Is the backend running?');
    } finally {
      setLoading(false);
    }
  }

  const [onOrder, setOnOrder] = useState<Map<number, OnOrder>>(new Map());

  // Only signed-in users can read purchase orders. The note is an extra, so if this fails the
  // product list still works without it.
  useEffect(() => {
    if (!isAuthenticated) return;
    getPurchaseOrders()
      .then((list) => setOnOrder(onOrderByProduct(list)))
      .catch(() => setOnOrder(new Map()));
  }, [isAuthenticated]);

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showInactive]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSuccess(null);
      await createProduct(form);
      setSuccess(`Product "${form.name}" added.`);
      setForm(emptyForm(categories[0]?.id ?? 0));
      setPriceSuggestion(null);
      setShowForm(false);
      await refresh();
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err instanceof Error ? err.message : 'Failed to create product');
      setError(message);
    }
  }

  async function handleGenerateDescription() {
    if (!form.name.trim()) {
      setError('Enter a product name first so the AI has something to describe.');
      return;
    }
    const categoryName = categories.find((c) => c.id === form.categoryId)?.name ?? '';
    setGeneratingDescription(true);
    try {
      const description = await generateProductDescription({
        productName: form.name,
        categoryName,
      });
      setForm((f) => ({ ...f, description }));
      setError(null);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err instanceof Error ? err.message : 'Failed to generate description');
      setError(message);
    } finally {
      setGeneratingDescription(false);
    }
  }

  const priceInputs = JSON.stringify([form.name, form.categoryId, form.description]);

  async function handleSuggestPrice() {
    if (!form.name.trim()) {
      setError('Enter a product name first so the AI has something to price.');
      return;
    }
    const categoryName = categories.find((c) => c.id === form.categoryId)?.name ?? '';
    setSuggestingPrice(true);
    setPriceSuggestion(null);
    try {
      const suggestion = await suggestPrice({
        productName: form.name,
        categoryName,
        description: form.description,
      });
      setPriceSuggestion({ ...suggestion, inputs: priceInputs });
      setError(null);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err instanceof Error ? err.message : 'Failed to suggest a price');
      setError(message);
    } finally {
      setSuggestingPrice(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      const category = await createCategory(newCategoryName.trim());
      setNewCategoryName('');
      setShowNewCategory(false);
      const updated = await getCategories();
      setCategories(updated);
      setForm((f) => ({ ...f, categoryId: category.id }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add category');
    }
  }

  async function handleAdjust(product: Product, change: number, reason: string) {
    setSuccess(null);
    try {
      const updated = await adjustStock(product.id, change, reason);
      setAdjustingId(null);
      setError(null);
      setSuccess(`${product.name} now has ${updated.quantityOnHand} in stock.`);
      await refresh();
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err instanceof Error ? err.message : 'Failed to adjust stock');
      setError(message);
    }
  }

  async function handleDeactivate(product: Product) {
    if (!confirm(`Deactivate "${product.name}"? It will be hidden but its history is kept.`)) return;
    await deactivateProduct(product.id);
    await refresh();
  }

  async function handleReactivate(product: Product) {
    await reactivateProduct(product.id);
    await refresh();
  }

  return (
    <div>
      <div className="page-header">
        <h1>Products</h1>
        <div className="header-actions">
          {isAdmin && (
            <label className="inline-checkbox">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Show inactive
            </label>
          )}
          {isAuthenticated && (
            <button className="btn primary" onClick={() => setShowForm((s) => !s)}>
              {showForm ? 'Cancel' : '+ New Product'}
            </button>
          )}
        </div>
      </div>

      {!isAuthenticated && (
        <p className="info-banner">
          You're viewing as a guest. <a href="/login">Sign in</a> to add products, adjust stock, or place orders.
        </p>
      )}

      <SuccessMessage message={success} onDismiss={() => setSuccess(null)} />
      {error && <p className="error-banner">{error}</p>}

      {showForm && (
        <form className="panel form-grid" onSubmit={handleCreate}>
          <label>
            SKU
            <input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
          </label>
          <label>
            Name
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="description-field">
            Description
            <div className="description-row">
              <textarea
                rows={2}
                value={form.description}
                placeholder="Optional — write your own, or generate one with AI"
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
              <button
                type="button"
                className="btn small"
                onClick={handleGenerateDescription}
                disabled={generatingDescription}
              >
                {generatingDescription ? 'Generating…' : '✨ Generate'}
              </button>
            </div>
          </label>
          <label>
            Category
            <select
              required
              value={form.categoryId || ''}
              onChange={(e) => setForm({ ...form, categoryId: Number(e.target.value) })}
            >
              <option value="" disabled>Select a category…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Unit Price
            <input
              required
              type="number"
              step="0.01"
              min="0"
              value={form.unitPrice}
              onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) })}
            />
          </label>
          <label>
            Initial Quantity
            <input
              required
              type="number"
              min="0"
              value={form.quantityOnHand}
              onChange={(e) => setForm({ ...form, quantityOnHand: Number(e.target.value) })}
            />
          </label>
          <label>
            Reorder Threshold
            <input
              required
              type="number"
              min="0"
              value={form.reorderThreshold}
              onChange={(e) => setForm({ ...form, reorderThreshold: Number(e.target.value) })}
            />
          </label>
          <div className="price-suggest-row">
            <button type="button" className="btn small" onClick={handleSuggestPrice} disabled={suggestingPrice}>
              {suggestingPrice ? 'Suggesting…' : '✨ Suggest price'}
            </button>
            {priceSuggestion?.inputs === priceInputs && (
              <div className="price-suggestion" role="status">
                <div>
                  AI suggestion: <span className="mono">${priceSuggestion.suggestedPrice.toFixed(2)}</span>
                </div>
                <div className="minisub">{priceSuggestion.reasoning}</div>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setForm((f) => ({ ...f, unitPrice: priceSuggestion.suggestedPrice }))}
                >
                  Use this price
                </button>
              </div>
            )}
          </div>
          <button className="btn primary" type="submit">Create Product</button>

          <div className="new-category-row">
            {showNewCategory ? (
              <>
                <input
                  placeholder="New category name"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                />
                <button type="button" className="btn small" onClick={handleAddCategory}>Add</button>
                <button type="button" className="btn small" onClick={() => setShowNewCategory(false)}>Cancel</button>
              </>
            ) : (
              <button type="button" className="btn small" onClick={() => setShowNewCategory(true)}>
                + New category
              </button>
            )}
          </div>
        </form>
      )}

      {loading ? (
        <p>Loading products…</p>
      ) : (
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th className="expand-col"><span className="sr-only">Details</span></th>
              <th>SKU</th>
              <th>Name</th>
              <th>Category</th>
              <th>Unit Price</th>
              <th>Stock Level</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const level = stockLevel(p.quantityOnHand, p.reorderThreshold);
              const expanded = expandedId === p.id;
              const toggle = () => setExpandedId(expanded ? null : p.id);
              const rowClass = [
                !p.isActive ? 'row-inactive' : p.isLowStock ? 'row-warning' : '',
                expanded ? 'row-expanded' : '',
              ].filter(Boolean).join(' ');
              return (
              <Fragment key={p.id}>
              <tr className={rowClass} onClick={toggle} style={{ cursor: 'pointer' }}>
                <td className="expand-col" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className={`expand-btn${expanded ? ' open' : ''}`}
                    onClick={toggle}
                    aria-expanded={expanded}
                    aria-controls={`product-detail-${p.id}`}
                    aria-label={`${expanded ? 'Hide' : 'Show'} details for ${p.name}`}
                  >
                    <span className="expand-chevron" aria-hidden="true">›</span>
                  </button>
                </td>
                <td className="mono nowrap">{p.sku}</td>
                <td className="nowrap"><span className="product-name">{p.name}</span></td>
                <td className="nowrap">{p.categoryName}</td>
                <td className="mono nowrap">${p.unitPrice.toFixed(2)}</td>
                <td>
                  <div className="stock-level">
                    <span className="mono" style={{ minWidth: 28, display: 'inline-block' }}>{p.quantityOnHand}</span>
                    <div className="stock-bar-track">
                      <div
                        className="stock-bar-fill"
                        style={{ width: `${level.pct}%`, background: STOCK_BAR_COLOR[level.className] }}
                      />
                    </div>
                    <span className={`stock-pill ${level.className}`}>{level.label}</span>
                  </div>
                </td>
                <td className="nowrap">
                  {!p.isActive ? 'Inactive' : p.isLowStock ? '⚠️ Low Stock' : 'OK'}
                  {isAuthenticated && p.isActive && p.isLowStock && (
                    <div className="restock-action" onClick={(e) => e.stopPropagation()}>
                      <Link
                        className="btn small primary"
                        to={`/purchase-orders?product=${p.id}`}
                        aria-label={`Restock ${p.name}`}
                      >
                        Restock
                      </Link>
                      {!!onOrder.get(p.id)?.ordered && (
                        <div className="on-order">{onOrder.get(p.id)!.ordered} on order</div>
                      )}
                      {!!onOrder.get(p.id)?.draft && (
                        <div className="on-order">{onOrder.get(p.id)!.draft} in draft</div>
                      )}
                    </div>
                  )}
                </td>
                <td className="actions" onClick={(e) => e.stopPropagation()}>
                  {isAuthenticated ? (
                    <>
                      <Link className="btn small" to={`/stock-movements?productId=${p.id}`}>History</Link>
                      {p.isActive ? (
                        <>
                          <button
                            className="btn small"
                            aria-expanded={adjustingId === p.id}
                            aria-label={`Adjust stock of ${p.name}`}
                            onClick={() => {
                              setSuccess(null);
                              setAdjustingId(adjustingId === p.id ? null : p.id);
                            }}
                          >
                            Adjust
                          </button>
                          {isAdmin && (
                            <button className="btn small danger" onClick={() => handleDeactivate(p)}>Deactivate</button>
                          )}
                        </>
                      ) : (
                        isAdmin && (
                          <button className="btn small" onClick={() => handleReactivate(p)}>Reactivate</button>
                        )
                      )}
                    </>
                  ) : (
                    <span className="minisub">—</span>
                  )}
                </td>
              </tr>
              {adjustingId === p.id && (
                <tr className="detail-row">
                  <td colSpan={8}>
                    <AdjustStockForm
                      product={p}
                      onSave={(change, reason) => handleAdjust(p, change, reason)}
                      onCancel={() => setAdjustingId(null)}
                    />
                  </td>
                </tr>
              )}
              {expanded && (
                <tr className="detail-row" id={`product-detail-${p.id}`}>
                  <td colSpan={8}>
                    <ProductDetailPanel product={p} />
                  </td>
                </tr>
              )}
              </Fragment>
              );
            })}
            {products.length === 0 && (
              <tr>
                <td colSpan={8} className="empty-state">No products yet. Create one above.</td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}
