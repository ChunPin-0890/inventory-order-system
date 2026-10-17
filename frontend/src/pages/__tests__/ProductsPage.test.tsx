import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import ProductsPage from '../ProductsPage';
import * as productsApi from '../../api/products';
import * as categoriesApi from '../../api/categories';
import * as stockMovementsApi from '../../api/stockMovements';
import { useAuth } from '../../auth/AuthContext';
import type { Product } from '../../types';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: vi.fn(),
}));

const mockProducts: Product[] = [
  {
    id: 1, sku: 'SKU-A', name: 'Widget A', description: 'A handy widget', categoryId: 1, categoryName: 'Hardware',
    unitPrice: 5, quantityOnHand: 10, reorderThreshold: 2, isLowStock: false, isActive: true, createdAt: '2026-01-01T00:00:00Z',
  },
];

describe('ProductsPage — opening product details', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      isAuthenticated: false,
      isAdmin: false,
      login: vi.fn(),
      logout: vi.fn(),
    });
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue(mockProducts);
    vi.spyOn(categoriesApi, 'getCategories').mockResolvedValue([{ id: 1, name: 'Hardware' }]);
    vi.spyOn(stockMovementsApi, 'getStockMovements').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a hint that product names open details', async () => {
    render(<MemoryRouter><ProductsPage /></MemoryRouter>);

    expect(await screen.findByText('Click a product name for details.')).toBeInTheDocument();
  });

  it('opens the detail drawer when the product name button is clicked', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ProductsPage /></MemoryRouter>);

    const nameButton = await screen.findByRole('button', { name: 'Widget A' });
    expect(screen.queryByLabelText('Close')).not.toBeInTheDocument();

    await user.click(nameButton);

    // The drawer renders a Close button and the product's description.
    expect(await screen.findByLabelText('Close')).toBeInTheDocument();
    expect(screen.getByText('A handy widget')).toBeInTheDocument();
  });
});
