import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { BackHeader, EyeToggleButton } from "./AuthUI";
import "./Auth.css";

const readStoredResetSession = () => {
  try {
    const raw = sessionStorage.getItem("zetto_reset_session");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const ResetPassword = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const isChangePasswordMode =
    location.pathname.includes("/change-password") || Boolean(user);

  const storedReset = readStoredResetSession();
  const identifier = location.state?.identifier || storedReset?.identifier || "";
  const otp = location.state?.otp || storedReset?.otp || "";

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  if (!isChangePasswordMode && (!identifier || !otp)) {
    return <Navigate to="/forget" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (isChangePasswordMode && !currentPassword) {
      setError("Please enter your current password.");
      return;
    }

    if (newPassword.length < 8 || !/\d/.test(newPassword)) {
      setError("Password must be at least 8 characters and include at least 1 number.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      if (isChangePasswordMode) {
        await apiClient.put("/auth/change-password", {
          currentPassword,
          newPassword,
        });
        setSuccess("Password updated successfully.");
        setTimeout(() => {
          navigate("/dashboard/profile", { replace: true });
        }, 1000);
      } else {
        await apiClient.post("/auth/reset-password", {
          identifier,
          otp,
          newPassword,
        });
        sessionStorage.removeItem("zetto_reset_session");
        setSuccess("Password updated successfully. Redirecting to sign in...");
        setTimeout(() => {
          navigate("/login", { replace: true });
        }, 1200);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to update password. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <main className="auth-container">
        <BackHeader
          title={isChangePasswordMode ? "Change Password" : "New Password"}
          fallbackTo={isChangePasswordMode ? "/dashboard/profile" : "/auth-otp"}
        />

        <section className="auth-intro">
          <h1 className="auth-heading">Set new password</h1>
          <p className="auth-subheading">
            Choose a strong password with at least 8 characters and 1 number.
          </p>
        </section>

        <section className="auth-card">
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert error" role="alert">
                {error}
              </div>
            )}
            {success && (
              <div className="auth-alert success" role="status">
                {success}
              </div>
            )}

            {isChangePasswordMode && (
              <div className="auth-field">
                <label className="auth-label" htmlFor="reset-current-password">
                  Current password
                </label>
                <div className="auth-input-wrap">
                  <input
                    id="reset-current-password"
                    type={showCurrent ? "text" : "password"}
                    className="auth-input"
                    placeholder="Enter current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    disabled={submitting}
                  />
                  <EyeToggleButton
                    visible={showCurrent}
                    onClick={() => setShowCurrent((prev) => !prev)}
                  />
                </div>
              </div>
            )}

            <div className="auth-field">
              <label className="auth-label" htmlFor="reset-new-password">
                New password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="reset-new-password"
                  type={showNew ? "text" : "password"}
                  className="auth-input"
                  placeholder="••••••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  disabled={submitting}
                />
                <EyeToggleButton
                  visible={showNew}
                  onClick={() => setShowNew((prev) => !prev)}
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="reset-confirm-password">
                Confirm new password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="reset-confirm-password"
                  type={showConfirm ? "text" : "password"}
                  className="auth-input"
                  placeholder="••••••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  disabled={submitting}
                />
                <EyeToggleButton
                  visible={showConfirm}
                  onClick={() => setShowConfirm((prev) => !prev)}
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
              <span>{submitting ? "Updating Password..." : "Update Password"}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};

export default ResetPassword;
