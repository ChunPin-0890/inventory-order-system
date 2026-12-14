import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Layout from '../Layout';
import { useAuth } from '../../auth/AuthContext';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: vi.fn(),
}));
vi.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

function sidebarAs(isAuthenticated: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    isAuthenticated,
    isAdmin: false,
    login: vi.fn(),
    logout: vi.fn(),
    setDisplayName: vi.fn(),
  });
  render(<Layout />, { wrapper: MemoryRouter });
  return within(screen.getByRole('navigation', { name: 'Main' }));
}

describe('Layout sidebar', () => {
  it('groups every page for signed-in users', () => {
    const nav = sidebarAs(true);

    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Dashboard',
      'Products',
      'Stock Movements',
      'Sales Orders',
      'Purchase Orders',
      'Suppliers',
      'Settings',
      'About',
    ]);
    expect(nav.getByText('Purchasing')).toBeInTheDocument();
  });

  it('shows guests only the public pages and hides empty groups', () => {
    const nav = sidebarAs(false);

    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(['Products', 'About']);
    expect(nav.queryByText('Purchasing')).not.toBeInTheDocument();
  });
});
