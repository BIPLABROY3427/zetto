import { useState } from "react";
import { Link } from "react-router-dom";
import { WalletBackButton } from "../wallet/WalletUI";
import "../wallet/Wallet.css";
import "./Profile.css";

const CheckToggle = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    className={`settings-check-toggle ${checked ? "on" : ""}`}
    onClick={onChange}
  >
    {checked && (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )}
  </button>
);

const SettingsSecurity = () => {
  const [faceId, setFaceId] = useState(true);
  const [twoFactor, setTwoFactor] = useState(true);
  const [pushNotif, setPushNotif] = useState(true);
  const [currency, setCurrency] = useState("INR (₹)");

  return (
    <div className="wallet-page">
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <WalletBackButton fallbackTo="/dashboard/account-settings" />
          <h1 className="wallet-center-title">Settings &amp; Security</h1>
          <span style={{ width: 40 }} aria-hidden="true" />
        </header>

        <div className="settings-group-label">Security</div>
        <section className="settings-card">
          <div className="settings-row">
            <div>
              <div className="settings-row-title">Face ID Unlock</div>
              <div className="settings-row-sub">Require Face ID to open Zetto</div>
            </div>
            <CheckToggle
              checked={faceId}
              onChange={() => setFaceId((prev) => !prev)}
              label="Toggle Face ID Unlock"
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-row-title">2-Factor Authentication</div>
              <div className="settings-row-sub">OTP required for payouts</div>
            </div>
            <CheckToggle
              checked={twoFactor}
              onChange={() => setTwoFactor((prev) => !prev)}
              label="Toggle 2-Factor Authentication"
            />
          </div>
        </section>

        <div className="settings-group-label">Preferences</div>
        <section className="settings-card">
          <div className="settings-row">
            <div>
              <div className="settings-row-title">Push Notifications</div>
              <div className="settings-row-sub">Instant Pay In &amp; Payout alerts</div>
            </div>
            <CheckToggle
              checked={pushNotif}
              onChange={() => setPushNotif((prev) => !prev)}
              label="Toggle Push Notifications"
            />
          </div>

          <div className="settings-row">
            <div className="settings-row-title">Default Currency</div>
            <button
              type="button"
              className="settings-currency-btn"
              onClick={() =>
                setCurrency((prev) => (prev === "INR (₹)" ? "USDT ($)" : "INR (₹)"))
              }
            >
              {currency}
            </button>
          </div>
        </section>

        <div className="settings-group-label">Support</div>
        <section className="settings-card">
          <Link to="/dashboard/tickets" className="settings-row">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span className="wallet-action-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M4 13V12C4 7.6 7.6 4 12 4C16.4 4 20 7.6 20 12V13M4 13C4 14.7 5.3 16 7 16H8V11H7C5.3 11 4 12.3 4 13ZM20 13C20 14.7 18.7 16 17 16H16V11H17C18.7 11 20 12.3 20 13ZM16 16V18C16 19.1 15.1 20 14 20H12"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <div>
                <div className="settings-row-title">24/7 Priority Chat</div>
                <div className="settings-row-sub">Average reply under 2 mins</div>
              </div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" color="#9ca3af">
              <path
                d="M9 6L15 12L9 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
        </section>

        <div className="settings-version">Zetto iOS v2.4.0 (Build 418)</div>
      </main>
    </div>
  );
};

export default SettingsSecurity;
