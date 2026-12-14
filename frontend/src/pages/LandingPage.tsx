import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const TECH_STACK = [
  'React', 'TypeScript', '.NET 8', 'EF Core', 'Azure SQL', 'Azure App Service', 'GitHub Actions',
];

const HIGHLIGHTS = [
  {
    title: 'Sales and restocking',
    body: 'Selling to customers takes stock out; receiving a purchase order from a supplier puts it back. Low-stock items get a Restock button, and every change is logged.',
  },
  {
    title: 'Concurrency-safe stock management',
    body: 'Optimistic concurrency tokens and database transactions prevent overselling when two orders race for the same inventory.',
  },
  {
    title: 'Order state machine',
    body: 'Sales orders move through Pending → Confirmed → Shipped → Completed/Cancelled, with every transition validated server-side.',
  },
  {
    title: 'JWT auth with role-based access',
    body: 'Admin and Staff roles, a public guest mode, and permission checks enforced on the API — not just hidden in the UI.',
  },
  {
    title: 'AI helpers, with limits',
    body: 'Draft a product description or get a suggested price. Sign-in and AI requests are rate limited, with a daily cap on AI use.',
  },
  {
    title: 'Tested CI/CD pipeline',
    body: '60 backend and 50 frontend tests run on every push, and a failing test stops that deployment. 4 more stress tests run separately against a real SQL Server.',
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="landing">
      <section className="landing-hero">
        <h1>📦 Inventory &amp; Order System</h1>
        <p className="landing-tagline">
          A full-stack portfolio project for a small business: track products and stock, sell to
          customers and restock from suppliers. Built end-to-end and deployed live on Azure.
        </p>
        <div className="landing-cta">
          {isAuthenticated ? (
            <>
              <Link className="btn primary" to="/dashboard">Go to Dashboard</Link>
              <Link className="btn" to="/products">View products</Link>
            </>
          ) : (
            <>
              <Link className="btn primary" to="/products">Browse as Guest</Link>
              <Link className="btn" to="/login">Sign in</Link>
            </>
          )}
        </div>
        <div className="landing-tech">
          {TECH_STACK.map((tech) => (
            <span key={tech} className="tech-badge">{tech}</span>
          ))}
        </div>
      </section>

      <section className="landing-highlights">
        {HIGHLIGHTS.map((h) => (
          <div key={h.title} className="panel highlight-card">
            <h2>{h.title}</h2>
            <p>{h.body}</p>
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
