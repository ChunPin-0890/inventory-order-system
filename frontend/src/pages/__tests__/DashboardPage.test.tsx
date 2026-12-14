import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi, beforeAll, afterEach } from 'vitest';
import DashboardPage from '../DashboardPage';
import * as ordersApi from '../../api/orders';
import * as productsApi from '../../api/products';
import type { Order, OrderStatus } from '../../types';

const order = (id: number, status: OrderStatus): Order => ({
  id, orderNumber: `ORD-${id}`, customerName: 'Grace Tan', status, totalAmount: 10,
  createdAt: new Date().toISOString(), items: [],
});

describe('DashboardPage sales orders by status', () => {
  // jsdom has no ResizeObserver, which the chart's container needs.
  beforeAll(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists each status with its count, in the order an order moves through them', async () => {
    vi.spyOn(productsApi, 'getProducts').mockResolvedValue([]);
    vi.spyOn(ordersApi, 'getOrders').mockResolvedValue([
      order(1, 'Completed'), order(2, 'Pending'), order(3, 'Completed'), order(4, 'Confirmed'),
    ]);
    render(<DashboardPage />);

    const legend = await screen.findByRole('list');
    expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Pending1', 'Confirmed1', 'Completed2',
    ]);
    expect(screen.getByText('orders').previousSibling).toHaveTextContent('4');
  });
});
