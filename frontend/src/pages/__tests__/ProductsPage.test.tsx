import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import ProductsPage from '../ProductsPage';
import * as productsApi from '../../api/products';
import * as purchaseOrdersApi from '../../api/purchaseOrders';
import * as categoriesApi from '../../api/categories';
import * as aiApi from '../../api/ai';
import * as stockMovementsApi from '../../api/stockMovements';
import { useAuth } from '../../auth/AuthContext';
import type { Product, PurchaseOrder, PurchaseOrderStatus, StockMovement } from '../../types';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: vi.fn(),
}));

const mockProducts: Product[] = [
  {
    id: 1, sku: 'SKU-A', name: 'Widget A', description: 'A handy widget', categoryId: 1, categoryName: 'Hardware',
    unitPrice: 5, quantityOnHand: 10, reorderThreshold: 2, isLowStock: false, isActive: true, createdAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 2, sku: 'SKU-B', name: 'Widget B', description: 'A scarce widget', categoryId: 1, categoryName: 'Hardware',
    unitPrice: 3, quantityOnHand: 1, reorderThreshold: 2, isLowStock: true, isActive: true, createdAt: '2026-01-01T00:00:00Z',
  },
];

// The API returns movements newest first; the panel shows the first one.
const mockMovements: StockMovement[] = [
  {
    id: 2, productId: 1, productName: 'Widget A', type: 'StockOut', quantity: 3,
    reason: 'Order ORD-1', orderId: 1, createdAt: '2026-06-08T06:49:00Z',
  },
  {
    id: 1, productId: 1, productName: 'Widget A', type: 'StockIn', quantity: 13,
    reason: 'Initial stock', orderId: null, createdAt: '2026-06-01T06:49:00Z',
  },
];

function renderPage() {
  return render(
    <MemoryRouter>
      <ProductsPage />
    </MemoryRouter>,
  );
}

describe('ProductsPage — expandable product rows', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: false,
      isAdmin: false,
      login: vi.fn(),
      logout: vi.fn(),
      setDisplayName: vi.fn(),
    });
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue(mockProducts);
    vi.spyOn(categoriesApi, 'getCategories').mockResolvedValue([{ id: 1, name: 'Hardware' }]);
    vi.spyOn(stockMovementsApi, 'getStockMovements').mockResolvedValue(mockMovements);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts collapsed, with a toggle button per row', async () => {
    renderPage();

    const toggleA = await screen.findByRole('button', { name: 'Show details for Widget A' });
    expect(toggleA).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Show details for Widget B' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('A handy widget')).not.toBeInTheDocument();
  });

  it('expands to show description, reorder status and the last movement', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Show details for Widget A' }));

    expect(screen.getByRole('button', { name: 'Hide details for Widget A' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('A handy widget')).toBeInTheDocument();
    expect(screen.getByText('8 above reorder point')).toBeInTheDocument();
    // Last movement is the newest one (a sale), so it shows a minus sign, not a plus.
    expect(await screen.findByText('Order ORD-1')).toBeInTheDocument();
    expect(screen.getByText('−3')).toBeInTheDocument();
  });

  it('says how far below the reorder point a low-stock product is', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Show details for Widget B' }));

    expect(screen.getByText('1 below reorder point')).toBeInTheDocument();
  });

  it('collapses again when the toggle is clicked a second time', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Show details for Widget A' }));
    expect(screen.getByText('A handy widget')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide details for Widget A' }));
    expect(screen.queryByText('A handy widget')).not.toBeInTheDocument();
  });

  it('keeps only one row open at a time', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Show details for Widget A' }));
    expect(screen.getByText('A handy widget')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show details for Widget B' }));

    expect(screen.getByText('A scarce widget')).toBeInTheDocument();
    expect(screen.queryByText('A handy widget')).not.toBeInTheDocument();
  });

  it('also toggles when the row itself is clicked, without double-toggling via the button', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByText('Widget A'));
    expect(screen.getByText('A handy widget')).toBeInTheDocument();

    // The chevron sits inside the row; its click must not bubble and toggle twice.
    await user.click(screen.getByRole('button', { name: 'Hide details for Widget A' }));
    expect(screen.queryByText('A handy widget')).not.toBeInTheDocument();
  });
});

describe('ProductsPage — price suggestion', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: true,
      isAdmin: false,
      login: vi.fn(),
      logout: vi.fn(),
      setDisplayName: vi.fn(),
    });
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue(mockProducts);
    vi.spyOn(categoriesApi, 'getCategories').mockResolvedValue([{ id: 1, name: 'Hardware' }]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function openForm() {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Widget A');
    await user.click(screen.getByRole('button', { name: '+ New Product' }));
    return user;
  }

  it('shows the suggestion and only fills the price when asked', async () => {
    const spy = vi.spyOn(aiApi, 'suggestPrice').mockResolvedValue({ suggestedPrice: 12.5, reasoning: 'Typical price.' });
    const user = await openForm();

    await user.type(screen.getByLabelText('Name'), 'Organizer');
    await user.click(screen.getByRole('button', { name: /Suggest price/ }));

    expect(await screen.findByText('$12.50')).toBeInTheDocument();
    expect(screen.getByText('Typical price.')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith({ productName: 'Organizer', categoryName: 'Hardware', description: '' });
    expect(screen.getByLabelText('Unit Price')).toHaveValue(0);

    await user.click(screen.getByRole('button', { name: 'Use this price' }));
    expect(screen.getByLabelText('Unit Price')).toHaveValue(12.5);
  });

  it('hides the suggestion once the product name changes', async () => {
    vi.spyOn(aiApi, 'suggestPrice').mockResolvedValue({ suggestedPrice: 12.5, reasoning: 'Typical price.' });
    const user = await openForm();

    await user.type(screen.getByLabelText('Name'), 'Organizer');
    await user.click(screen.getByRole('button', { name: /Suggest price/ }));
    await screen.findByText('$12.50');
    await user.type(screen.getByLabelText('Name'), ' XL');

    expect(screen.queryByText('$12.50')).not.toBeInTheDocument();
  });

  it('asks for a name before calling the API', async () => {
    const spy = vi.spyOn(aiApi, 'suggestPrice');
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: /Suggest price/ }));

    expect(screen.getByText('Enter a product name first so the AI has something to price.')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows the server message when the suggestion fails', async () => {
    vi.spyOn(aiApi, 'suggestPrice').mockRejectedValue({ response: { data: { message: 'Groq is not configured.' } } });
    const user = await openForm();

    await user.type(screen.getByLabelText('Name'), 'Organizer');
    await user.click(screen.getByRole('button', { name: /Suggest price/ }));

    expect(await screen.findByText('Groq is not configured.')).toBeInTheDocument();
  });
});

describe('ProductsPage Restock button', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('appears only on low-stock products and links to a purchase order for them', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: true,
      isAdmin: false,
      login: vi.fn(),
      logout: vi.fn(),
      setDisplayName: vi.fn(),
    });
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue(mockProducts);
    vi.spyOn(categoriesApi, 'getCategories').mockResolvedValue([{ id: 1, name: 'Hardware' }]);
    vi.spyOn(purchaseOrdersApi, 'getPurchaseOrders').mockResolvedValue([]);
    renderPage();

    expect(await screen.findByRole('link', { name: 'Restock Widget B' })).toHaveAttribute(
      'href',
      '/purchase-orders?product=2',
    );
    expect(screen.queryByRole('link', { name: 'Restock Widget A' })).not.toBeInTheDocument();
  });
});

describe('ProductsPage on-order note', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows what is still to arrive beside the Restock button', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: true,
      isAdmin: false,
      login: vi.fn(),
      logout: vi.fn(),
      setDisplayName: vi.fn(),
    });
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue(mockProducts);
    vi.spyOn(categoriesApi, 'getCategories').mockResolvedValue([{ id: 1, name: 'Hardware' }]);
    const po = (id: number, status: PurchaseOrderStatus, orderedQuantity: number, receivedQuantity = 0): PurchaseOrder => ({
      id, poNumber: `PO-${id}`, supplierId: 1, supplierName: 'Acme', status,
      createdAt: '2026-01-01T00:00:00Z', orderedAt: null, expectedAt: null,
      items: [{ id, productId: 2, productName: 'Widget B', orderedQuantity, receivedQuantity }],
    });
    vi.spyOn(purchaseOrdersApi, 'getPurchaseOrders').mockResolvedValue([
      po(1, 'Ordered', 100, 40),
      po(2, 'Draft', 5),
      po(3, 'Received', 30, 30),
      po(4, 'Cancelled', 7),
    ]);
    renderPage();

    // Only the unreceived 60 of the sent order counts; received and cancelled orders don't.
    expect(await screen.findByText('60 on order')).toBeInTheDocument();
    expect(screen.getByText('5 in draft')).toBeInTheDocument();
  });
});

describe('ProductsPage stock adjustment', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: true,
      isAdmin: false,
      login: vi.fn(),
      logout: vi.fn(),
      setDisplayName: vi.fn(),
    });
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue(mockProducts);
    vi.spyOn(categoriesApi, 'getCategories').mockResolvedValue([{ id: 1, name: 'Hardware' }]);
    vi.spyOn(purchaseOrdersApi, 'getPurchaseOrders').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function openForm() {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Adjust stock of Widget A' }));
    return user;
  }

  it('saves the typed quantity and reason, then confirms it', async () => {
    const adjustSpy = vi
      .spyOn(productsApi, 'adjustStock')
      .mockResolvedValue({ ...mockProducts[0], quantityOnHand: 7 });
    const user = await openForm();
    const save = screen.getByRole('button', { name: 'Save adjustment' });

    await user.type(screen.getByLabelText('Change by'), '-3');
    expect(save).toBeDisabled(); // a reason is required
    await user.type(screen.getByLabelText('Reason'), 'Damaged');
    expect(screen.getByText('Stock: 10 → 7')).toBeInTheDocument();
    await user.click(save);

    expect(adjustSpy).toHaveBeenCalledWith(1, -3, 'Damaged');
    expect(await screen.findByRole('status')).toHaveTextContent('Widget A now has 7 in stock.');
  });

  it('will not remove more than is in stock', async () => {
    const user = await openForm();

    await user.type(screen.getByLabelText('Change by'), '-11');
    await user.type(screen.getByLabelText('Reason'), 'Count');

    expect(screen.getByText('Only 10 in stock to remove.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save adjustment' })).toBeDisabled();
  });
});
