import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { SERVER_BASE } from "../../services/apiClient";
import { WalletBottomNav } from "../wallet/WalletUI";
import "../wallet/Wallet.css";
import "./Profile.css";

const MENU_ITEMS = [
  {
    label: "Personal Information",
    to: "/dashboard/personal-info",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M5 20C5 16.7 8.1 14 12 14C15.9 14 19 16.7 19 20"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    label: "Bank Accounts",
    to: "/dashboard/bank-accounts",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
        <path
          d="M3 10H21M5 10V18M10 10V18M14 10V18M19 10V18M3 21H21M12 3L21 8H3L12 3Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    label: "UPI Details",
    to: "/dashboard/upi-details",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
        <rect x="4" y="4" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
        <rect x="14" y="4" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
        <rect x="4" y="14" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
        <path d="M14 14H17V17H14V14ZM17 17H20V20H17V17Z" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    label: "Change Password",
    to: "/dashboard/change-password",
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
        <rect x="5" y="11" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M8 11V7C8 4.8 9.8 3 12 3C14.2 3 16 4.8 16 7V11"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>
    ),
  },
];

const ChevronRight = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" color="#9ca3af">
    <path
      d="M9 6L15 12L9 18"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ProfilePage = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const name = user?.name || "Zetto User";
  const email = user?.email || "";
  const phone = user?.mobile || "Mobile not linked";
  const avatarSrc = user?.avatarUrl
    ? user.avatarUrl.startsWith("http") || user.avatarUrl.startsWith("data:")
      ? user.avatarUrl
      : SERVER_BASE
      ? `${SERVER_BASE}${user.avatarUrl}`
      : user.avatarUrl
    : "";
  const initials = name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "ZU";

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-page-header">
          <h1 className="wallet-page-title">Profile</h1>
          <Link
            to="/dashboard/settings"
            className="wallet-icon-btn"
            aria-label="Settings and Security"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
              <path
                d="M19.4 15A1.65 1.65 0 0 0 19.73 16.82L19.79 16.88A2 2 0 1 1 16.96 19.71L16.9 19.65A1.65 1.65 0 0 0 15.08 19.32A1.65 1.65 0 0 0 14 20.85V21A2 2 0 1 1 10 21V20.91A1.65 1.65 0 0 0 8.92 19.38A1.65 1.65 0 0 0 7.1 19.71L7.04 19.77A2 2 0 1 1 4.21 16.94L4.27 16.88A1.65 1.65 0 0 0 4.6 15.06A1.65 1.65 0 0 0 3.07 14H3A2 2 0 1 1 3 10H3.09A1.65 1.65 0 0 0 4.62 8.92A1.65 1.65 0 0 0 4.29 7.1L4.23 7.04A2 2 0 1 1 7.06 4.21L7.12 4.27A1.65 1.65 0 0 0 8.94 4.6H9A1.65 1.65 0 0 0 10 3.09V3A2 2 0 1 1 14 3V3.09A1.65 1.65 0 0 0 15.08 4.62A1.65 1.65 0 0 0 16.9 4.29L16.96 4.23A2 2 0 1 1 19.79 7.06L19.73 7.12A1.65 1.65 0 0 0 19.4 8.94V9A1.65 1.65 0 0 0 20.91 10H21A2 2 0 1 1 21 14H20.91A1.65 1.65 0 0 0 19.4 15Z"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            </svg>
          </Link>
        </header>

        <section className="profile-hero-card">
          <div className="profile-avatar-wrap">
            <div className="profile-avatar-circle">
              {avatarSrc ? <img src={avatarSrc} alt={name} /> : initials}
            </div>
            <Link
              to="/dashboard/personal-info"
              className="profile-cam-badge"
              aria-label="Edit profile photo"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 8H7L9 5H15L17 8H20C21.1 8 22 8.9 22 10V18C22 19.1 21.1 20 20 20H4C2.9 20 2 19.1 2 18V10C2 8.9 2.9 8 4 8Z"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <circle cx="12" cy="14" r="3" stroke="currentColor" strokeWidth="2" />
              </svg>
            </Link>
          </div>
          <div>
            <div className="profile-user-name">{name}</div>
            <div className="profile-user-meta">{email}</div>
            <div className="profile-user-meta">{phone}</div>
          </div>
        </section>

        <nav className="profile-menu-card" aria-label="Account Settings">
          {MENU_ITEMS.map((item) => (
            <Link key={item.label} to={item.to} className="profile-menu-row">
              <span className="profile-menu-left">
                <span className="profile-menu-icon">{item.icon}</span>
                <span>{item.label}</span>
              </span>
              <ChevronRight />
            </Link>
          ))}
        </nav>

        <div className="profile-menu-card">
          <Link to="/dashboard/notifications" className="profile-menu-row">
            <span className="profile-menu-left">
              <span className="profile-menu-icon neutral">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M15 17H5.5C6.8 15.6 7.5 13.7 7.5 11.5V10C7.5 7.5 9.5 5.5 12 5.5C14.5 5.5 16.5 7.5 16.5 10V11.5C16.5 13.7 17.2 15.6 18.5 17H15ZM10 17C10 18.1 10.9 19 12 19C13.1 19 14 18.1 14 17"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span>Notifications</span>
            </span>
            <ChevronRight />
          </Link>
        </div>

        <button type="button" className="profile-logout-btn" onClick={handleLogout}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
            <path
              d="M9 21H5C3.9 21 3 20.1 3 19V5C3 3.9 3.9 3 5 3H9M16 17L21 12L16 7M21 12H9"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Logout</span>
        </button>

        <WalletBottomNav active="profile" />
      </main>
    </div>
  );
};

export default ProfilePage;
