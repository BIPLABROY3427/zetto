import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { BackHeader, MailIcon, ResetBadgeIcon } from "./AuthUI";
import "./Auth.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s-]{10,16}$/;

const Forget = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!authLoading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const clean = identifier.trim();
    if (!clean || (!EMAIL_RE.test(clean) && !PHONE_RE.test(clean))) {
      setError("Please enter a valid registered email address or mobile number.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const { data } = await apiClient.post("/auth/forgot-password", {
        identifier: clean,
      });

      const otpSession = {
        identifier: data?.identifier || clean,
        flow: "reset",
      };
      sessionStorage.setItem("zetto_otp_session", JSON.stringify(otpSession));
      navigate("/auth-otp", { state: otpSession });
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to send verification code. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <main className="auth-container">
        <BackHeader title="Forgot Password" fallbackTo="/login" />

        <section className="auth-intro">
          <div className="auth-icon-pill">
            <ResetBadgeIcon />
          </div>
          <h1 className="auth-heading">Reset your password</h1>
          <p className="auth-subheading">
            Enter your registered email address or mobile number to receive a
            6-digit verification code.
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
              <label className="auth-label" htmlFor="forget-identifier">
                Email or mobile number
              </label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon">
                  <MailIcon />
                </span>
                <input
                  id="forget-identifier"
                  type="text"
                  className="auth-input"
                  placeholder="aarav.mehta@zetto.in"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="email"
                  disabled={submitting}
                />
              </div>
            </div>

            <button
              type="submit"
              className="auth-btn-primary"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting && <span className="auth-btn-spinner" aria-hidden="true" />}
              <span>{submitting ? "Sending OTP..." : "Send OTP"}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};

export default Forget;
