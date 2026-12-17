import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { EyeToggleButton, LockIcon, MailIcon, UserIcon } from "../auth/AuthUI";
import "./Admin.css";

const AdminLogin = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading, login } = useAuth();

  const [hasAdmin, setHasAdmin] = useState(true);
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiClient
      .get("/admin/setup-status")
      .then(({ data }) => {
        if (active && typeof data?.hasAdmin === "boolean") {
          setHasAdmin(data.hasAdmin);
        }
      })
      .catch(() => {
        // default to normal sign in if status check fails
      });
    return () => {
      active = false;
    };
  }, []);

  if (!authLoading && user && (user.role === "admin" || user.role === "superadmin")) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanIdentifier = identifier.trim();
    if (!hasAdmin) {
      if (!name.trim() || !cleanIdentifier || password.length < 8) {
        setError("Enter admin name, valid email, and password (min 8 chars).");
        return;
      }
    } else if (!cleanIdentifier || !password) {
      setError("Please enter admin email/mobile and password.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const endpoint = hasAdmin ? "/admin/login" : "/admin/setup";
      const payload = hasAdmin
        ? { identifier: cleanIdentifier, password }
        : { name: name.trim(), email: cleanIdentifier, mobile: mobile.trim(), password };

      const { data } = await apiClient.post(endpoint, payload);

      if (!data?.status || !data?.token || !data?.user) {
        setError(data?.message || "Unexpected server response.");
        return;
      }

      login(data.user, data.token, data.refreshToken);
      navigate("/admin/dashboard", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Admin authentication failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="adm-login-page">
      <aside className="adm-brand-panel">
        <div className="adm-brand-head">
          <img src="/fanicon.png" alt="Zetto" className="adm-brand-logo-img" />
          <div>
            <div className="adm-brand-name">Zetto Admin</div>
            <div className="adm-brand-sub">Isolated App Console</div>
          </div>
        </div>

        <div className="adm-brand-body">
          <h2 className="adm-brand-tagline">
            Control Live
            <br />
            <span>USDT &amp; Wallet Rates</span>
          </h2>
          <p className="adm-brand-desc">
            Separate Zetto App administration for managing live USDT to INR rates,
            TRC20 deposits, and app-only user wallets without affecting gateway data.
          </p>
          <ul className="adm-brand-features">
            <li>Dedicated AppUser &amp; AppTransaction database</li>
            <li>Instant USDT / INR rate &amp; fee updates</li>
            <li>TRC20 deposit address &amp; UPI QR configuration</li>
            <li>Approve or reject deposit verification receipts</li>
          </ul>
        </div>

        <div className="adm-brand-footer">
          © {new Date().getFullYear()} zetto.store · Zetto App Admin
        </div>
      </aside>

      <main className="adm-form-panel">
        <div className="adm-form-card">
          <div className="adm-card-icon">
            <LockIcon />
          </div>
          <h1 className="adm-card-title">
            {hasAdmin ? "Admin Sign In" : "Create App Admin"}
          </h1>
          <p className="adm-card-sub">
            {hasAdmin
              ? "Sign in to the Zetto App Administration Dashboard"
              : "No app admin exists yet. Create your isolated app admin account."}
          </p>

          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div
                role="alert"
                style={{
                  marginBottom: 14,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#b91c1c",
                  padding: "10px 12px",
                  borderRadius: 10,
                  fontSize: "0.82rem",
                }}
              >
                {error}
              </div>
            )}

            {!hasAdmin && (
              <>
                <div className="adm-field">
                  <label className="adm-label" htmlFor="admin-name">
                    Admin Full Name
                  </label>
                  <div className="adm-input-wrap">
                    <span style={{ color: "#64748b", display: "inline-flex" }}>
                      <UserIcon />
                    </span>
                    <input
                      id="admin-name"
                      type="text"
                      className="adm-input"
                      placeholder="Zetto Admin"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                </div>

                <div className="adm-field">
                  <label className="adm-label" htmlFor="admin-mobile">
                    Mobile Number (Optional)
                  </label>
                  <div className="adm-input-wrap">
                    <input
                      id="admin-mobile"
                      type="tel"
                      className="adm-input"
                      placeholder="+91 98765 43210"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="adm-field">
              <label className="adm-label" htmlFor="admin-identifier">
                {hasAdmin ? "Admin Email or Mobile" : "Admin Email Address"}
              </label>
              <div className="adm-input-wrap">
                <span style={{ color: "#64748b", display: "inline-flex" }}>
                  <MailIcon />
                </span>
                <input
                  id="admin-identifier"
                  type="text"
                  className="adm-input"
                  placeholder="admin@zetto.store"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  disabled={submitting}
                  autoFocus
                />
              </div>
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="admin-password">
                Password
              </label>
              <div className="adm-input-wrap">
                <span style={{ color: "#64748b", display: "inline-flex" }}>
                  <LockIcon />
                </span>
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  className="adm-input"
                  placeholder={hasAdmin ? "••••••••••••" : "Minimum 8 characters"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={hasAdmin ? "current-password" : "new-password"}
                  disabled={submitting}
                />
                <EyeToggleButton
                  visible={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                />
              </div>
            </div>

            <button
              type="submit"
              className="adm-submit-btn"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting
                ? hasAdmin
                  ? "Signing In..."
                  : "Creating Admin..."
                : hasAdmin
                  ? "Sign In to Admin"
                  : "Create Admin & Enter Dashboard"}
            </button>
          </form>

          <div
            style={{
              marginTop: 20,
              textAlign: "center",
              fontSize: "0.82rem",
              color: "#64748b",
            }}
          >
            Wallet User?{" "}
            <Link
              to="/login"
              style={{ color: "#2563eb", fontWeight: 600, textDecoration: "none" }}
            >
              Go to App Sign In
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default AdminLogin;
