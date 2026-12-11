import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import "./Auth.css";
import {
  EyeToggleButton,
  LockIcon,
  UserIcon,
} from "./AuthUI";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

const isValidIdentifier = (value) => {
  const trimmed = value.trim();
  return EMAIL_RE.test(trimmed) || PHONE_RE.test(trimmed);
};

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: authLoading, login } = useAuth();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({
    identifier: false,
    password: false,
  });

  const redirectTo = location.state?.from?.pathname || "/dashboard";

  if (!authLoading && user) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier || !isValidIdentifier(cleanIdentifier)) {
      setFieldErrors({ identifier: true, password: !password });
      setError("Please enter a valid email address or mobile number.");
      return;
    }

    if (!password || password.length < 6) {
      setFieldErrors({ identifier: false, password: true });
      setError("Password must be at least 6 characters.");
      return;
    }

    setError("");
    setFieldErrors({ identifier: false, password: false });
    setSubmitting(true);

    try {
      const { data } = await apiClient.post("/auth/login", {
        identifier: cleanIdentifier,
        password,
      });

      if (!data?.status || !data?.token || !data?.user) {
        setError(data?.message || "Unexpected server response. Please try again.");
        return;
      }

      login(data.user, data.token, data.refreshToken);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(
        getApiErrorMessage(err, "Sign in failed. Please check your credentials and try again.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <main className="auth-container">
        <div className="auth-brand-row">
          <img
            src="/fanicon.png"
            alt="Zetto"
            className="auth-brand-icon"
          />
          <span className="auth-brand-name">Zetto</span>
        </div>

        <section className="auth-intro login-intro">
          <h1 className="auth-heading">Welcome back</h1>
          <p className="auth-subheading">
            Sign in to manage your INR &amp; USDT wallet.
          </p>
        </section>

        <section className="auth-card">
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert error" role="alert">
                {error}
              </div>
            )}

            <div className="auth-field">
              <label className="auth-label" htmlFor="login-identifier">
                Email or mobile number
              </label>
              <div
                className={`auth-input-wrap ${fieldErrors.identifier ? "invalid" : ""}`}
              >
                <span className="auth-input-icon">
                  <UserIcon />
                </span>
                <input
                  id="login-identifier"
                  type="text"
                  className="auth-input"
                  placeholder="aarav.mehta@zetto.in"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (fieldErrors.identifier) {
                      setFieldErrors((prev) => ({ ...prev, identifier: false }));
                    }
                  }}
                  autoComplete="username"
                  autoFocus
                  disabled={submitting}
                  aria-invalid={fieldErrors.identifier}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="login-password">
                Password
              </label>
              <div
                className={`auth-input-wrap ${fieldErrors.password ? "invalid" : ""}`}
              >
                <span className="auth-input-icon">
                  <LockIcon />
                </span>
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  className="auth-input"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: false }));
                    }
                  }}
                  autoComplete="current-password"
                  disabled={submitting}
                  aria-invalid={fieldErrors.password}
                />
                <EyeToggleButton
                  visible={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                />
              </div>
            </div>

            <div className="auth-forgot-row">
              <Link to="/forget" className="auth-link">
                Forgot Password?
              </Link>
            </div>

            <button
              type="submit"
              className="auth-btn-primary"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting && <span className="auth-btn-spinner" aria-hidden="true" />}
              <span>{submitting ? "Signing In..." : "Sign In"}</span>
            </button>
          </form>
        </section>

        <footer className="auth-footer">
          Don&apos;t have an account? <Link to="/signup">Sign Up</Link>
        </footer>
      </main>
    </div>
  );
};

export default Login;
