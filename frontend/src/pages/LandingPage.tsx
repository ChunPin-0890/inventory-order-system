import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import dashboardDark from '../assets/dashboard-dark.jpg';
import dashboardLight from '../assets/dashboard-light.jpg';

const REPO_URL = 'https://github.com/ChunPin-0890/inventory-order-system';

// Typed by hand, so update these when tests are added or removed.
const TEST_STATS = [
  { count: 60, label: 'backend tests on every push' },
  { count: 53, label: 'frontend tests on every push' },
  { count: 4, label: 'stress tests on a real SQL Server' },
];

const TECH_GROUPS = [
  { title: 'Frontend', items: ['React', 'TypeScript', 'Vite', 'Vitest'] },
  { title: 'Backend', items: ['.NET 8', 'ASP.NET Core', 'EF Core', 'xUnit'] },
  { title: 'Cloud & CI', items: ['Azure SQL', 'Azure App Service', 'Azure Static Web Apps', 'GitHub Actions'] },
];

const HIGHLIGHTS = [
  {
    icon: '🔁',
    title: 'Sales and restocking',
    body: 'Selling to customers takes stock out; receiving a purchase order from a supplier puts it back. Low-stock items get a Restock button, and every change is logged.',
  },
  {
    icon: '🔒',
    title: 'Concurrency-safe stock management',
    body: 'Optimistic concurrency tokens and database transactions prevent overselling when two orders race for the same inventory.',
  },
  {
    icon: '🧭',
    title: 'Order state machine',
    body: 'Sales orders move through Pending → Confirmed → Shipped → Completed/Cancelled, with every transition validated server-side.',
  },
  {
    icon: '🔑',
    title: 'JWT auth with role-based access',
    body: 'Admin and Staff roles, a public guest mode, and permission checks enforced on the API — not just hidden in the UI.',
  },
  {
    icon: '✨',
    title: 'AI helpers, with limits',
    body: 'Draft a product description or get a suggested price. Sign-in and AI requests are rate limited, with a daily cap on AI use.',
  },
  {
    icon: '🚀',
    title: 'Tested CI/CD pipeline',
    body: 'Each push builds and tests the app before deploying it, and a failing test stops that deployment.',
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-intro">
          <h1>
            Stock, sales and restocking <span className="accent">in one place.</span>
          </h1>
          <p className="landing-tagline">
            A full-stack portfolio project for a small business: track products and stock, sell to
            customers and restock from suppliers. Built end-to-end and deployed live on Azure.
          </p>
          <div className="landing-cta">
            {isAuthenticated ? (
              <Link className="btn primary" to="/dashboard">Go to Dashboard</Link>
            ) : (
              <>
                <Link className="btn primary" to="/products">Browse as Guest</Link>
                <Link className="btn" to="/login">Sign in</Link>
              </>
            )}
            <a className="btn" href={REPO_URL} target="_blank" rel="noreferrer">View source on GitHub</a>
          </div>
        </div>
        {/* One picture per theme; CSS shows the matching one. */}
        <div className="landing-shot">
          <img className="shot-dark" src={dashboardDark} alt="The dashboard, with stock and sales charts" />
          <img className="shot-light" src={dashboardLight} alt="The dashboard, with stock and sales charts" />
        </div>
      </section>

      <section className="landing-stats" aria-label="Automated tests">
        {TEST_STATS.map((s) => (
          <div key={s.label}>
            <strong>{s.count}</strong>
            <span>{s.label}</span>
          </div>
        ))}
      </section>

      <section className="landing-highlights">
        {HIGHLIGHTS.map((h) => (
          <div key={h.title} className="panel highlight-card">
            <span className="highlight-icon" aria-hidden="true">{h.icon}</span>
            <h2>{h.title}</h2>
            <p>{h.body}</p>
          </div>
        ))}
      </section>

      <section className="landing-tech">
        {TECH_GROUPS.map((group) => (
          <div key={group.title}>
            <h2>{group.title}</h2>
            <ul>
              {group.items.map((tech) => (
                <li key={tech} className="tech-badge">{tech}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {!isAuthenticated && (
        <section className="landing-footer-note panel">
          <p>
            Demo accounts are available on the sign-in page (Admin and Staff) — or browse the
            product catalog right now without an account using "Browse as Guest" above.
          </p>
        </section>
      )}
    </div>
  );
}
