import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from '../SettingsPage';
import { getAccount, updateDisplayName } from '../../api/account';
import { useAuth } from '../../auth/AuthContext';

vi.mock('../../api/account', () => ({
  getAccount: vi.fn(),
  updateDisplayName: vi.fn(),
}));
vi.mock('../../auth/AuthContext', () => ({
  useAuth: vi.fn(),
}));
vi.mock('../../theme/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

const setDisplayName = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: { username: 'staff', role: 'Staff', token: 't', expiresAt: '2099-01-01' },
    isAuthenticated: true,
    isAdmin: false,
    login: vi.fn(),
    logout: vi.fn(),
    setDisplayName,
  });
  vi.mocked(getAccount).mockResolvedValue({ username: 'staff', role: 'Staff', displayName: 'Sam' });
});

describe('SettingsPage', () => {
  it('saves a new display name and updates the header', async () => {
    vi.mocked(updateDisplayName).mockResolvedValue({ username: 'staff', role: 'Staff', displayName: 'Alex' });
    render(<SettingsPage />);
    const input = screen.getByLabelText('Display name');
    await waitFor(() => expect(input).toHaveValue('Sam'));

    await userEvent.clear(input);
    await userEvent.type(input, 'Alex');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(updateDisplayName).toHaveBeenCalledWith('Alex');
    expect(setDisplayName).toHaveBeenLastCalledWith('Alex');
    expect(await screen.findByRole('status')).toHaveTextContent('Display name saved.');
  });

  it('shows why the API refused a name', async () => {
    vi.mocked(updateDisplayName).mockRejectedValue({
      response: { data: { message: 'Display name can only contain letters, numbers and spaces.' } },
    });
    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByLabelText('Display name')).toHaveValue('Sam'));

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Display name can only contain letters, numbers and spaces.')).toBeInTheDocument();
  });
});
