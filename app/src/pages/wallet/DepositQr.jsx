import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import "./Wallet.css";
import { formatInr } from "./walletData";
import { WalletBackButton } from "./WalletUI";

const PRESET_AMOUNTS = [2000, 3000, 5000, 10000];
const MIN_DEPOSIT_INR = 2000;

const DepositQr = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [amount, setAmount] = useState("2000");
  const [processing, setProcessing] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [error, setError] = useState("");

  const balance = Number(user?.balance ?? 0);
  const numericAmount = Number(amount) || 0;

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
      <main className="wallet-shell no-bottom-nav">
        <header className="wallet-page-header">
          <div className="wallet-page-header-left">
            <WalletBackButton fallbackTo="/dashboard" />
            <h1 className="wallet-page-title">Deposit</h1>
          </div>
          <span className="wallet-balance-pill">Bal: ₹{formatInr(balance)}</span>
        </header>

        <form className="wallet-stack-gap" onSubmit={handleSubmitDeposit}>
          {error && <div className="auth-alert error">{error}</div>}

          {paymentOrder && (
            <div className="auth-alert success">
              Opening ZettoPay Payment Link for Order #{paymentOrder.referenceId}...
            </div>
          )}

          <section className="wallet-card wallet-card-padded">
            <div className="deposit-amount-top">
              <span className="deposit-amount-label">Deposit Amount (INR)</span>
              <span className="deposit-fee-tag">ZettoPay · Instant</span>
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
                  key={preset}
                  type="button"
                  disabled={processing}
                  className={`deposit-chip ${numericAmount === preset ? "active" : ""
                    }`}
                  onClick={() => setAmount(String(preset))}
                >
                  ₹{preset.toLocaleString("en-IN")}
                </button>
              ))}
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
                  Enter an amount (min ₹{MIN_DEPOSIT_INR}) and submit to open the secure ZettoPay checkout link automatically.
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
                  Complete payment with GPay, PhonePe, Paytm, or BHIM. Your wallet credits automatically after confirmation.
                </div>
              </div>
            </div>
          </section>

          <button
            type="submit"
            className="wallet-btn-primary"
            disabled={processing}
          >
            <span>{processing ? "Processing..." : "Pay Now"}</span>
          </button>

          {paymentOrder?.paymentUrl && (
            <>
              <a
                href={paymentOrder.paymentUrl}
                className="wallet-btn-soft"
                style={{ textDecoration: "none", display: "flex", justifyContent: "center" }}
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
        </form>
      </main>
    </div>
  );
};

export default DepositQr;
