import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import "./Wallet.css";
import { formatInr } from "./walletData";
import { WalletBackButton } from "./WalletUI";

const PRESET_AMOUNTS = [
  { value: 2000, label: "₹2k" },
  { value: 5000, label: "₹5k" },
  { value: 10000, label: "₹10k" },
  { value: 20000, label: "₹20k" },
];
const MIN_DEPOSIT_INR = 2000;
const DEPOSIT_COMMISSION_RATE = 0.08;

const DepositQr = () => {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();

  const [amount, setAmount] = useState("2000");
  const [liveBalance, setLiveBalance] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiClient
      .get("/dashboard")
      .then(({ data }) => {
        const bal = data?.data?.user?.balance;
        if (active && typeof bal === "number") {
          setLiveBalance(bal);
          updateUser({ balance: bal });
        }
      })
      .catch(() => {
        // fallback cleanly to cached auth balance
      });
    return () => {
      active = false;
    };
  }, [updateUser]);

  const balance = Number(liveBalance ?? user?.balance ?? 0);
  const numericAmount = Math.max(0, Number(amount) || 0);
  const bonusInr = Number((numericAmount * DEPOSIT_COMMISSION_RATE).toFixed(2));
  const totalWalletCredit = Number((numericAmount + bonusInr).toFixed(2));

  const handleSubmitDeposit = async (e) => {
    e.preventDefault();
    if (processing) return;

    if (!Number.isFinite(numericAmount) || numericAmount < MIN_DEPOSIT_INR) {
      setError("Minimum deposit amount is ₹2,000 via ZettoPay.");
      return;
    }

    setError("");
    setProcessing(true);

    try {
      const { data } = await apiClient.post(
        "/deposit/qr",
        { amount: numericAmount },
        { timeout: 20000 }
      );
      const orderData = data?.data;
      const paymentUrl = orderData?.paymentUrl;

      if (!data?.status || !paymentUrl) {
        setError(data?.message || "Failed to generate ZettoPay payment link.");
        setProcessing(false);
        return;
      }

      setPaymentOrder(orderData);
      window.location.assign(paymentUrl);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to initiate ZettoPay deposit."));
      setProcessing(false);
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell with-sticky-cta">
        <header className="wallet-page-header">
          <div className="wallet-page-header-left">
            <WalletBackButton fallbackTo="/dashboard" />
            <h1 className="wallet-page-title">Deposit</h1>
          </div>
          <span className="wallet-balance-pill">Bal: ₹{formatInr(balance)}</span>
        </header>

        <form className="wallet-stack-gap" onSubmit={handleSubmitDeposit}>
          <div className="deposit-bonus-banner">
            <div className="deposit-bonus-badge">+8% COMMISSION BONUS</div>
            <div className="deposit-bonus-title">
              Earn Instant 8% Extra on Every Deposit
            </div>
            <div className="deposit-bonus-sub">
              Deposit via ZettoPay UPI &amp; receive <strong>8% extra bonus</strong>{" "}
              credited directly to your wallet automatically.
            </div>
          </div>

          {error && <div className="auth-alert error">{error}</div>}

          {paymentOrder && (
            <div className="auth-alert success">
              Opening ZettoPay Payment Link for Order #{paymentOrder.referenceId}
              ...
            </div>
          )}

          <section className="wallet-card wallet-card-padded">
            <div className="deposit-amount-top">
              <span className="deposit-amount-label">Deposit Amount (INR)</span>
              <span className="deposit-fee-tag">+8% Bonus Included</span>
            </div>

            <div className="deposit-input-row">
              <span className="deposit-currency">₹</span>
              <input
                type="number"
                min={MIN_DEPOSIT_INR}
                className="deposit-amount-input"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={processing}
                aria-label="Deposit amount in INR"
              />
            </div>

            <div className="deposit-chips-row">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  disabled={processing}
                  className={`deposit-chip ${numericAmount === preset.value ? "active" : ""
                    }`}
                  onClick={() => setAmount(String(preset.value))}
                >
                  <span>{preset.label}</span>
                  <span className="deposit-chip-bonus">
                    +₹{Math.round(preset.value * DEPOSIT_COMMISSION_RATE).toLocaleString("en-IN")}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="deposit-breakdown-card" aria-label="Deposit Commission Summary">
            <div className="deposit-breakdown-row">
              <span>Deposit Pay Amount</span>
              <strong>₹{formatInr(numericAmount)}</strong>
            </div>
            <div className="deposit-breakdown-row bonus">
              <span>Extra Commission (8%)</span>
              <strong>+₹{formatInr(bonusInr)}</strong>
            </div>
            <div className="deposit-breakdown-row total">
              <span>Total Credited to Wallet</span>
              <span>₹{formatInr(totalWalletCredit)}</span>
            </div>
          </section>

          <section className="wallet-card wallet-card-padded">
            <h2 className="deposit-info-heading">How ZettoPay Deposit Works</h2>

            <div className="deposit-info-item">
              <span className="deposit-info-icon">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <div>
                <div className="deposit-info-title">Instant Payment Link</div>
                <div className="deposit-info-desc">
                  Enter an amount (min ₹{MIN_DEPOSIT_INR.toLocaleString("en-IN")})
                  and tap Pay to open the secure ZettoPay checkout link.
                </div>
              </div>
            </div>

            <div className="deposit-info-item">
              <span className="deposit-info-icon">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <div className="deposit-info-title">Pay via Any UPI App</div>
                <div className="deposit-info-desc">
                  Complete payment with GPay, PhonePe, Paytm, or BHIM.
                </div>
              </div>
            </div>

            <div className="deposit-info-item">
              <span className="deposit-info-icon bonus">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                  <circle
                    cx="12"
                    cy="12"
                    r="9"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                  <path
                    d="M9 12L11 14L15 10"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <div className="deposit-info-title">
                  Instant +8% Commission Credit
                </div>
                <div className="deposit-info-desc">
                  Upon confirmation, your deposit amount plus 8% commission bonus
                  credits automatically to your wallet.
                </div>
              </div>
            </div>
          </section>

          {paymentOrder?.paymentUrl && (
            <>
              <a
                href={paymentOrder.paymentUrl}
                className="wallet-btn-soft"
                style={{
                  textDecoration: "none",
                  display: "flex",
                  justifyContent: "center",
                }}
              >
                Open Payment Link Again
              </a>
              <button
                type="button"
                className="wallet-btn-outline"
                onClick={() =>
                  navigate(
                    `/dashboard/payin-receipt?ref=${encodeURIComponent(
                      paymentOrder.referenceId
                    )}`,
                    { state: paymentOrder }
                  )
                }
              >
                Check Payment Status
              </button>
            </>
          )}

          <div className="deposit-sticky-bar">
            <button
              type="submit"
              className="wallet-btn-primary"
              disabled={processing}
            >
              <span>
                {processing
                  ? "Processing..."
                  : numericAmount >= MIN_DEPOSIT_INR
                    ? `Pay ₹${formatInr(numericAmount)} · Get ₹${formatInr(totalWalletCredit)}`
                    : "Pay Now"}
              </span>
            </button>
          </div>
        </form>
      </main>
    </div>
  );
};

export default DepositQr;
