import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { BackHeader, EyeToggleButton } from "./AuthUI";
import "./Auth.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

const Signup = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    mobile: "",
    password: "",
    confirmPassword: "",
  });
  const [agreed, setAgreed] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!authLoading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const fullName = form.fullName.trim();
    const email = form.email.trim().toLowerCase();
    const mobile = form.mobile.trim();

    if (fullName.length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!EMAIL_RE.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!PHONE_RE.test(mobile)) {
      setError("Please enter a valid mobile number (10-16 digits).");
      return;
    }
    if (form.password.length < 8 || !/\d/.test(form.password)) {
      setError("Password must be at least 8 characters and include at least 1 number.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!agreed) {
      setError("Please agree to Zetto's Terms & Conditions and Privacy Policy.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const { data } = await apiClient.post("/auth/register", {
        fullName,
        email,
        mobile,
        password: form.password,
      });

      const otpSession = {
        identifier: data?.identifier || email,
        flow: "signup",
      };
      sessionStorage.setItem("zetto_otp_session", JSON.stringify(otpSession));
      navigate("/auth-otp", { state: otpSession });
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to create account. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <main className="auth-container">
        <BackHeader
          title="Create Account"
          subtitle="Start with your Zetto digital wallet"
          fallbackTo="/login"
        />

        <section className="auth-card">
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert error" role="alert">
                {error}
              </div>
            )}

            <div className="auth-field">
              <label className="auth-label" htmlFor="signup-name">
                Full name
              </label>
              <div className="auth-input-wrap">
                <input
                  id="signup-name"
                  type="text"
                  className="auth-input"
                  placeholder="Aarav Mehta"
                  value={form.fullName}
                  onChange={handleChange("fullName")}
                  autoComplete="name"
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="signup-email">
                Email address
              </label>
              <div className="auth-input-wrap">
                <input
                  id="signup-email"
                  type="email"
                  className="auth-input"
                  placeholder="aarav.mehta@zetto.in"
                  value={form.email}
                  onChange={handleChange("email")}
                  autoComplete="email"
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="signup-mobile">
                Mobile number
              </label>
              <div className="auth-input-wrap">
                <input
                  id="signup-mobile"
                  type="tel"
                  className="auth-input"
                  placeholder="+91 98765 43210"
                  value={form.mobile}
                  onChange={handleChange("mobile")}
                  autoComplete="tel"
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="signup-password">
                Password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  className="auth-input"
                  placeholder="Minimum 8 characters & 1 number"
                  value={form.password}
                  onChange={handleChange("password")}
                  autoComplete="new-password"
                  disabled={submitting}
                />
                <EyeToggleButton
                  visible={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="signup-confirm">
                Confirm password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="signup-confirm"
                  type={showConfirm ? "text" : "password"}
                  className="auth-input"
                  placeholder="Re-enter password"
                  value={form.confirmPassword}
                  onChange={handleChange("confirmPassword")}
                  autoComplete="new-password"
                  disabled={submitting}
                />
                <EyeToggleButton
                  visible={showConfirm}
                  onClick={() => setShowConfirm((prev) => !prev)}
                />
              </div>
            </div>

            <label className="auth-terms-row">
              <input
                type="checkbox"
                className="auth-checkbox-input"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                disabled={submitting}
              />
              <span className={`auth-checkbox-circle ${agreed ? "checked" : ""}`}>
                {agreed && (
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M3.5 8.5L6.5 11.5L12.5 4.5"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </span>
              <span>
                I agree to Zetto&apos;s{" "}
                <Link to="/signup" className="auth-link" onClick={(e) => e.preventDefault()}>
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link to="/signup" className="auth-link" onClick={(e) => e.preventDefault()}>
                  Privacy Policy
                </Link>
                .
              </span>
            </label>

            <button
              type="submit"
              className="auth-btn-primary"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting && <span className="auth-btn-spinner" aria-hidden="true" />}
              <span>{submitting ? "Creating Account..." : "Create Account"}</span>
            </button>
          </form>
        </section>

        <footer className="auth-footer">
          Already have an account? <Link to="/login">Login</Link>
        </footer>
      </main>
    </div>
  );
};

export default Signup;
