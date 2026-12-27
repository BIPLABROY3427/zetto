import { FiArrowRight, FiBookOpen, FiHome, FiLogIn } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ApiDocumentation from '../features/dashboard/pages/ApiDocumentation/ApiDocumentation';
import './PublicApiDocs.css';

const PublicApiDocs = () => {
  const { user } = useAuth();

  return (
    <div className="public-docs-root">
      <header className="public-docs-header">
        <div className="public-docs-header-inner">
          <div className="public-docs-brand-group">
            <Link to="/" className="public-docs-brand" aria-label="Zetto Pay Home">
              <img src="/logo.png" alt="Zetto Pay" className="public-docs-logo" />
            </Link>
            <span className="public-docs-badge">
              <FiBookOpen /> Public API Docs
            </span>
          </div>

          <nav className="public-docs-actions">
            <Link to="/" className="public-docs-btn-ghost">
              <FiHome /> Home
            </Link>
            {user ? (
              <Link to="/dashboard/api-docs" className="public-docs-btn-primary">
                Open in Dashboard <FiArrowRight />
              </Link>
            ) : (
              <>
                <Link to="/login" className="public-docs-btn-outline">
                  <FiLogIn /> Login
                </Link>
                <Link to="/signup" className="public-docs-btn-primary">
                  Get API Key <FiArrowRight />
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="public-docs-main">
        {!user && (
          <div className="public-docs-callout">
            <div>
              <strong>Public Developer Reference</strong>
              <span> — Sign up or login to generate your live <code>x-api-key</code> and manage webhooks.</span>
            </div>
            <Link to="/signup" className="public-docs-callout-link">
              Create Merchant Account <FiArrowRight />
            </Link>
          </div>
        )}

        <div className="public-docs-card-shell">
          <ApiDocumentation />
        </div>
      </main>
    </div>
  );
};

export default PublicApiDocs;
