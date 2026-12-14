import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import LandingPage from '../LandingPage';
import { useAuth } from '../../auth/AuthContext';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: vi.fn(),
}));

function renderAs(isAuthenticated: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    isAuthenticated,
    isAdmin: false,
    login: vi.fn(),
    logout: vi.fn(),
    setDisplayName: vi.fn(),
  });
  render(<LandingPage />, { wrapper: MemoryRouter });
}

describe('LandingPage', () => {
  it('offers guests browsing and sign in', () => {
    renderAs(false);

    expect(screen.getByRole('link', { name: 'Browse as Guest' })).toHaveAttribute('href', '/products');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('sends signed-in users to the app instead of asking them to sign in', () => {
    renderAs(true);

    expect(screen.getByRole('link', { name: 'Go to Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('links to the source code', () => {
    renderAs(false);

    expect(screen.getByRole('link', { name: 'View source on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/ChunPin-0890/inventory-order-system',
    );
  });
});
