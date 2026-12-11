import { useNavigate } from "react-router-dom";

export const ZettoMark = () => (
  <svg width="18" height="18" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path
      d="M12.5 14C17.5 13 22.8 12.6 27.5 13L12.2 26.8C17.2 27.2 22.8 26.6 27.8 25.8"
      stroke="#FFFFFF"
      strokeWidth="3.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const BackHeader = ({ title, subtitle, fallbackTo = "/login" }) => {
  const navigate = useNavigate();

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackTo);
    }
  };

  return (
    <header className={`auth-back-header ${subtitle ? "with-subtitle" : ""}`}>
      <button
        type="button"
        className="auth-back-btn"
        onClick={handleBack}
        aria-label="Go back"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M15 18L9 12L15 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {subtitle ? (
        <div>
          <h1 className="auth-header-title-lg">{title}</h1>
          <p className="auth-header-sub">{subtitle}</p>
        </div>
      ) : (
        <span className="auth-header-title">{title}</span>
      )}
    </header>
  );
};

export const UserIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.75" />
    <path
      d="M5 20C5 16.6863 8.13401 14 12 14C15.866 14 19 16.6863 19 20"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export const LockIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect
      x="5"
      y="11"
      width="14"
      height="10"
      rx="2.5"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <path
      d="M8 11V7C8 4.79086 9.79086 3 12 3C14.2091 3 16 4.79086 16 7V11"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <circle cx="12" cy="16" r="1.25" fill="currentColor" />
  </svg>
);

export const MailIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect
      x="3"
      y="5"
      width="18"
      height="14"
      rx="2.5"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <path
      d="M4 7L12 13L20 7"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const EyeToggleButton = ({ visible, onClick }) => (
  <button
    type="button"
    className="auth-eye-btn"
    onClick={onClick}
    aria-label={visible ? "Hide password" : "Show password"}
  >
    {visible ? (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M3 3L21 21M10.58 10.58C10.21 10.95 10 11.46 10 12C10 13.1 10.9 14 12 14C12.54 14 13.05 13.79 13.42 13.42M16.68 16.67C15.29 17.52 13.7 18 12 18C7 18 3.27 14.94 2 12C2.68 10.43 3.84 8.99 5.32 7.89M9.88 5.24C10.57 5.08 11.28 5 12 5C17 5 20.73 8.06 22 11C21.56 12.01 20.9 13 20.06 13.86"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ) : (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M2 12C3.5 8 7.5 5 12 5C16.5 5 20.5 8 22 12C20.5 16 16.5 19 12 19C7.5 19 3.5 16 2 12Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="2.75" stroke="currentColor" strokeWidth="1.75" />
      </svg>
    )}
  </button>
);

export const FaceIdIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="9.25" cy="10" r="1" fill="currentColor" />
    <circle cx="14.75" cy="10" r="1" fill="currentColor" />
    <path
      d="M8.75 14.25C9.5 15.5 10.65 16.1 12 16.1C13.35 16.1 14.5 15.5 15.25 14.25"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

export const ResetBadgeIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12C21 16.9706 16.9706 21 12 21C8.8 21 6 19.3 4.4 16.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M3 7V12H8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect x="9.5" y="11" width="5" height="4.2" rx="1" stroke="currentColor" strokeWidth="1.6" />
    <path
      d="M10.5 11V9.5C10.5 8.67 11.17 8 12 8C12.83 8 13.5 8.67 13.5 9.5V11"
      stroke="currentColor"
      strokeWidth="1.6"
    />
  </svg>
);
