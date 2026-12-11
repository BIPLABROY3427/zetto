import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./Splash.css";

const Splash = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [progress, setProgress] = useState(20);

  useEffect(() => {
    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          return 100;
        }
        return Math.min(prev + 16, 100);
      });
    }, 240);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (progress < 100 || authLoading) return undefined;

    const redirectTimer = setTimeout(() => {
      navigate(user ? "/dashboard" : "/login", { replace: true });
    }, 220);

    return () => clearTimeout(redirectTimer);
  }, [progress, authLoading, user, navigate]);

  return (
    <main className="splash-screen">
      <div className="splash-top-spacer" aria-hidden="true" />

      <section className="splash-center" aria-label="Zetto Brand">
        <div className="splash-logo-box" aria-hidden="true">
          <svg
            className="splash-logo-svg"
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M12.5 14C17.5 13 22.8 12.6 27.5 13L12.2 26.8C17.2 27.2 22.8 26.6 27.8 25.8"
              stroke="#FFFFFF"
              strokeWidth="3.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <h1 className="splash-title">Zetto</h1>
        <p className="splash-subtitle">Your Money. Your Control.</p>
      </section>

      <footer className="splash-bottom">
        <div
          className="splash-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="Loading application"
        >
          <div
            className="splash-progress-fill"
            style={{ width: `${progress}%` }}
          />
        </div>

        <Link to={user ? "/dashboard" : "/login"} className="splash-signin-link">
          {user ? "Continue to Home" : "Continue to Sign In"}
        </Link>
      </footer>
    </main>
  );
};

export default Splash;
