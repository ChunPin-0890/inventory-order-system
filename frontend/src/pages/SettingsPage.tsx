import { useEffect, useState } from 'react';
import { getAccount, updateDisplayName } from '../api/account';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import SuccessMessage from '../components/SuccessMessage';

// Matches the limit the API enforces.
const MAX_LENGTH = 30;

export default function SettingsPage() {
  const { user, setDisplayName } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    getAccount()
      .then((account) => {
        // The login is shared, so someone else may have changed the name since we signed in.
        setName(account.displayName ?? '');
        setDisplayName(account.displayName);
      })
      .catch(() => setError('Could not load your account. Is the backend running?'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const account = await updateDisplayName(name);
      setName(account.displayName ?? '');
      setDisplayName(account.displayName);
      setSuccess(account.displayName ? 'Display name saved.' : 'Display name cleared.');
    } catch (err: unknown) {
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(message ?? 'Could not save your display name.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings">
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="page-sub">Your profile and how the app looks.</p>
        </div>
      </div>

      <SuccessMessage message={success} onDismiss={() => setSuccess(null)} />
      {error && <p className="error-banner">{error}</p>}

      <section className="panel">
        <h2>Profile</h2>
        <form className="settings-form" onSubmit={handleSave}>
          <label htmlFor="display-name">Display name</label>
          <div className="settings-row">
            <input
              id="display-name"
              value={name}
              maxLength={MAX_LENGTH}
              disabled={loading}
              placeholder={user?.username}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn primary" type="submit" disabled={loading || saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
          <p className="settings-hint">
            Letters, numbers and spaces, up to {MAX_LENGTH}. Leave it blank to show your username.
            This demo account is shared, so other visitors will see this name.
          </p>
        </form>
        <dl className="settings-facts">
          <div>
            <dt>Username</dt>
            <dd>{user?.username}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{user?.role}</dd>
          </div>
        </dl>
      </section>

      <section className="panel">
        <h2>Appearance</h2>
        <div className="settings-row" role="group" aria-label="Theme">
          {(['dark', 'light'] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={theme === option ? 'btn primary' : 'btn'}
              aria-pressed={theme === option}
              onClick={() => theme !== option && toggleTheme()}
            >
              {option === 'dark' ? 'Dark' : 'Light'}
            </button>
          ))}
        </div>
        <p className="settings-hint">Saved in this browser only.</p>
      </section>
    </div>
  );
}
