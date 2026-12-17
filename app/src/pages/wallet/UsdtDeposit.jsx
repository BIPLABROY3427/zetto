import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { formatInr } from "./walletData";
import {
  StylizedQrSvg,
  UsdtHexIcon,
  WalletBackButton,
  WalletBottomNav,
} from "./WalletUI";
import "./Wallet.css";

const DEFAULT_TRC20_ADDRESS = "THvGzaGmsjJx2P6sP7XtMEoNzvBjMoaHyj";

const UsdtDeposit = () => {
  const { user } = useAuth();
  const [trc20Address, setTrc20Address] = useState(DEFAULT_TRC20_ADDRESS);
  const [rateInr, setRateInr] = useState(84.5);
  const [networkFee, setNetworkFee] = useState(1);
  const [minDepositUsdt, setMinDepositUsdt] = useState(100);
  const [liveBalance, setLiveBalance] = useState(null);
  const [copied, setCopied] = useState(false);
  const [txId, setTxId] = useState("");
  const [amountUsdtInput, setAmountUsdtInput] = useState("");
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    apiClient
      .get("/usdt/info")
      .then(({ data }) => {
        if (!active || !data?.data) return;
        if (data.data.address) setTrc20Address(data.data.address);
        if (data.data.rateInr) setRateInr(Number(data.data.rateInr));
        if (data.data.networkFeeUsdt !== undefined) {
          setNetworkFee(Number(data.data.networkFeeUsdt));
        }
        if (data.data.minDepositUsdt !== undefined) {
          setMinDepositUsdt(Number(data.data.minDepositUsdt));
        }
        if (data.data.balance !== undefined) {
          setLiveBalance(Number(data.data.balance));
        }
      })
      .catch(() => {
        // fallback cleanly to default config if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const balance = liveBalance ?? user?.balance ?? 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trc20Address);
    } catch {
      // ignore clipboard errors
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const cleanTxId = txId.trim();
    if (!cleanTxId) {
      setError("Please enter your TRC20 Transaction ID (TxID / Hash).");
      setSuccess("");
      return;
    }
    if (!/^[a-fA-F0-9]{64}$/.test(cleanTxId)) {
      setError("Please enter a valid 64-character TRC20 Transaction ID (TxID / Hash).");
      setSuccess("");
      return;
    }
    if (!receiptFile) {
      setError("Please attach your payment receipt screenshot.");
      setSuccess("");
      return;
    }

    setError("");
    setSuccess("");
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("txId", txId.trim());
      if (amountUsdtInput.trim()) {
        formData.append("amountUsdt", amountUsdtInput.trim());
      }
      formData.append("receipt", receiptFile);

      const { data } = await apiClient.post("/usdt/verify", formData, {
        timeout: 30000,
      });
      setSuccess(
        data?.message || "USDT deposit submitted for verification. Balance updates shortly."
      );
      setTxId("");
      setAmountUsdtInput("");
      setReceiptFile(null);
      setReceiptPreview("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to submit USDT deposit."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-page-header">
          <div className="wallet-page-header-left">
            <WalletBackButton fallbackTo="/dashboard" />
            <h1 className="wallet-page-title">USDT Recharge</h1>
          </div>
          <span className="wallet-balance-pill">Bal: ₹{formatInr(balance)}</span>
        </header>

        <div className="wallet-stack-gap">
          <section className="wallet-card wallet-card-padded">
            <div className="usdt-top-pills">
              <span className="usdt-network-pill">
                <UsdtHexIcon />
                <span>USDT · TRC20</span>
              </span>
              <span className="usdt-rate-pill">1 USDT = ₹{rateInr.toFixed(2)}</span>
            </div>

            <div className="usdt-qr-frame">
              <StylizedQrSvg value={trc20Address} centerLabel="T" />
            </div>

            <div className="usdt-addr-label">USDT Deposit Address (TRC20)</div>
            <div className="usdt-addr-box">
              <span className="usdt-addr-text">{trc20Address}</span>
              <button type="button" className="usdt-copy-btn" onClick={handleCopy}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                  <rect
                    x="9"
                    y="9"
                    width="11"
                    height="11"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.9"
                  />
                  <path
                    d="M5 15H4C2.9 15 2 14.1 2 13V4C2 2.9 2.9 2 4 2H13C14.1 2 15 2.9 15 4V5"
                    stroke="currentColor"
                    strokeWidth="1.9"
                  />
                </svg>
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </section>

          <div className="wallet-warning-banner static">
            <div className="wallet-warning-left">
              <svg
                className="wallet-warning-icon"
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                <path d="M12 11V16" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                <circle cx="12" cy="8" r="1" fill="currentColor" />
              </svg>
              <div>
                <div className="wallet-warning-title">
                  Minimum {minDepositUsdt} USDT Deposit · Zero Platform Fee
                </div>
                <div className="wallet-warning-sub">
                  Minimum deposit is {minDepositUsdt} USDT (TRC20). We deduct 0 fee —
                  100% of received USDT credits at ₹{rateInr.toFixed(2)}/USDT.
                  Exchanges (e.g. Binance) deduct ~{networkFee} USDT withdrawal fee,
                  so please send extra to cover your exchange fee.
                </div>
              </div>
            </div>
          </div>

          <section className="wallet-card wallet-card-padded">
            <form onSubmit={handleSubmit} noValidate>
              {error && (
                <div className="auth-alert error" style={{ marginBottom: 12 }}>
                  {error}
                </div>
              )}
              {success && (
                <div className="auth-alert success" style={{ marginBottom: 12 }}>
                  {success}
                </div>
              )}

              <div className="auth-field" style={{ marginBottom: 14 }}>
                <label className="auth-label" htmlFor="usdt-amount-input">
                  USDT Amount Sent (Min {minDepositUsdt} USDT)
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" style={{ fontWeight: 700 }}>
                    ₮
                  </span>
                  <input
                    id="usdt-amount-input"
                    type="number"
                    min={minDepositUsdt}
                    step="0.01"
                    className="auth-input"
                    placeholder={`e.g. ${minDepositUsdt} (₹${(minDepositUsdt * rateInr).toFixed(0)} INR)`}
                    value={amountUsdtInput}
                    onChange={(e) => setAmountUsdtInput(e.target.value)}
                  />
                </div>
                {Number(amountUsdtInput) > 0 && (
                  <div style={{ fontSize: "0.74rem", color: "#047857", marginTop: 4, fontWeight: 600 }}>
                    Estimated Credit: ₹{formatInr(Number(amountUsdtInput) * rateInr)} (@ ₹{rateInr.toFixed(2)}/USDT)
                  </div>
                )}
              </div>

              <div className="auth-field" style={{ marginBottom: 14 }}>
                <label className="auth-label" htmlFor="usdt-txid">
                  Transaction ID (TxID / Hash)
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" style={{ fontWeight: 700 }}>
                    #
                  </span>
                  <input
                    id="usdt-txid"
                    type="text"
                    className="auth-input"
                    placeholder="Enter TRC20 Transaction ID"
                    value={txId}
                    onChange={(e) => setTxId(e.target.value)}
                  />
                </div>
              </div>

              <div className="usdt-upload-head">
                <span className="auth-label" style={{ marginBottom: 0 }}>
                  Attach Payment Screenshot
                </span>
                <span className="usdt-required-tag">Required</span>
              </div>

              <label className="usdt-upload-dropzone">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const selected = e.target.files?.[0] || null;
                    setReceiptFile(selected);
                    if (selected) {
                      const reader = new FileReader();
                      reader.onload = () => setReceiptPreview(String(reader.result || ""));
                      reader.readAsDataURL(selected);
                    } else {
                      setReceiptPreview("");
                    }
                    e.target.value = "";
                  }}
                />
                {receiptPreview ? (
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    style={{
                      width: 48,
                      height: 48,
                      objectFit: "cover",
                      borderRadius: 10,
                      border: "1px solid #cbd5e1",
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <span className="usdt-upload-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                      <rect
                        x="3"
                        y="5"
                        width="18"
                        height="14"
                        rx="2.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      />
                      <circle cx="8.5" cy="10" r="1.5" fill="currentColor" />
                      <path
                        d="M5 17L10 12L13.5 15.5L16.5 12.5L19 16"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                )}
                <div>
                  <div className="usdt-upload-title">
                    {receiptFile
                      ? receiptFile.name
                      : "Tap to upload transfer receipt"}
                  </div>
                  <div className="usdt-upload-sub">
                    JPG, PNG, or WEBP screenshot for verification
                  </div>
                </div>
              </label>

              <button type="submit" className="wallet-btn-primary" disabled={submitting}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 3L14.5 5.2L17.8 4.8L18.5 8L21 10.2L19.8 13.3L20.8 16.5L17.7 17.8L16.2 20.8L12.9 19.9L9.8 21.2L8 18.4L4.8 17.6L5.2 14.3L3 11.8L5.3 9.4L5 6.1L8.3 5.5L10.3 3L12 3Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M9 12L11 14L15 10"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{submitting ? "Verifying..." : "Verify"}</span>
              </button>
            </form>
          </section>
        </div>

        <WalletBottomNav active="transactions" />
      </main>
    </div>
  );
};

export default UsdtDeposit;
