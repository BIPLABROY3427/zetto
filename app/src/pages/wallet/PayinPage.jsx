import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import "./Wallet.css";
import { formatInr } from "./walletData";
import { WalletBackButton, WalletBottomNav } from "./WalletUI";

const PayinPage = () => {
  const { user } = useAuth();
  const balance = Number(user?.balance || 0);

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-page-header" style={{ marginBottom: 14 }}>
          <WalletBackButton fallbackTo="/dashboard" />
          <h1 className="wallet-center-title">Payin</h1>
          <span className="wallet-balance-pill">₹{formatInr(balance)}</span>
        </header>

        <section className="wallet-card payin-empty-card" aria-label="Payin Status">
          <div className="payin-gif-wrap">
            <img
              src="/no-transactions.gif"
              alt="No Payin Transaction animation"
              className="payin-gif-img"
            />
          </div>

          <h2 className="payin-empty-title">No Transaction</h2>
          <p className="payin-empty-sub">
            There are no Payin transactions available right now. New Payin
            activity will appear here.
          </p>

          <Link to="/dashboard" className="payin-back-btn">
            Back to Home
          </Link>
        </section>

        <WalletBottomNav active="home" />
      </main>
    </div>
  );
};

export default PayinPage;
