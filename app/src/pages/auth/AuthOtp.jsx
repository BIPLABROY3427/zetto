import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { BackHeader } from "./AuthUI";
import "./Auth.css";

const OTP_LENGTH = 6;

const readStoredOtpSession = () => {
  try {
    const raw = sessionStorage.getItem("zetto_otp_session");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const AuthOtp = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const storedSession = readStoredOtpSession();
  const identifier = location.state?.identifier || storedSession?.identifier || "";
  const flow = location.state?.flow || storedSession?.flow || "reset";

  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(""));
  const [secondsLeft, setSecondsLeft] = useState(45);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const inputRefs = useRef([]);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  if (!identifier) {
    return <Navigate to="/login" replace />;
  }

  const handleDigitChange = (index, rawValue) => {
    const clean = rawValue.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      setDigits(next);
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, OTP_LENGTH).split("");
      const next = Array(OTP_LENGTH).fill("");
      pasted.forEach((char, idx) => {
        next[idx] = char;
      });
      setDigits(next);
      const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleResend = async () => {
    if (secondsLeft > 0 || resending) return;
    setError("");
    setInfo("");
    setResending(true);

    try {
      await apiClient.post("/auth/resend-otp", { identifier, flow });
      setDigits(Array(OTP_LENGTH).fill(""));
      setSecondsLeft(45);
      setInfo("A new 6-digit verification code has been sent.");
      inputRefs.current[0]?.focus();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to resend OTP. Please try again."));
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const code = digits.join("");
    if (code.length < OTP_LENGTH) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }

    setError("");
    setInfo("");
    setSubmitting(true);

    try {
      const { data } = await apiClient.post("/auth/verify-otp", {
        identifier,
        otp: code,
        flow,
      });

      sessionStorage.removeItem("zetto_otp_session");

      if (flow === "signup") {
        if (data?.token && data?.user) {
          login(data.user, data.token, data.refreshToken);
          navigate("/dashboard", { replace: true });
        } else {
          navigate("/login", { replace: true });
        }
      } else {
        const resetSession = {
          identifier: data?.identifier || identifier,
          otp: code,
        };
        sessionStorage.setItem("zetto_reset_session", JSON.stringify(resetSession));
        navigate("/reset-password", { state: resetSession });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Invalid or expired verification code."));
    } finally {
      setSubmitting(false);
    }
  };

  const formattedTime = `00:${String(secondsLeft).padStart(2, "0")}`;

  return (
    <div className="auth-page">
      <main className="auth-container">
        <BackHeader
          title="Verification"
          fallbackTo={flow === "signup" ? "/signup" : "/forget"}
        />

        <section className="auth-intro">
          <h1 className="auth-heading">Enter 6-digit OTP</h1>
          <p className="auth-subheading">
            We sent a verification code to <strong>{identifier}</strong>.
          </p>
        </section>

        <section className="auth-card">
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert error" role="alert">
                {error}
              </div>
            )}
            {info && (
              <div className="auth-alert success" role="status">
                {info}
              </div>
            )}

            <div className="auth-otp-grid">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={OTP_LENGTH}
                  className="auth-otp-box"
                  value={digit}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  aria-label={`OTP digit ${index + 1}`}
                  disabled={submitting}
                />
              ))}
            </div>

            <div className="auth-otp-meta">
              <span>
                {secondsLeft > 0
                  ? `Resend available in ${formattedTime}`
                  : "Didn't receive the code?"}
              </span>
              <button
                type="button"
                className="auth-resend-btn"
                disabled={secondsLeft > 0 || resending}
                onClick={handleResend}
              >
                {resending ? "Sending..." : "Resend Code"}
              </button>
            </div>

            <button
              type="submit"
              className="auth-btn-primary"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting && <span className="auth-btn-spinner" aria-hidden="true" />}
              <span>{submitting ? "Verifying..." : "Verify Code"}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};

export default AuthOtp;
