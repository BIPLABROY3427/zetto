import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import apiClient, { getApiErrorMessage } from "../../services/apiClient";
import { formatInr, formatShortDate, resolveTxIconType } from "./walletData";
import { TransactionBadge, WalletBottomNav } from "./WalletUI";
import "./Wallet.css";

const CATEGORY_TABS = [
  { key: "all", label: "All" },
  { key: "payin", label: "Pay In" },
  { key: "payout", label: "Payout" },
  { key: "usdt", label: "USDT" },
];

const STATUS_FILTERS = ["All Status", "Completed", "Pending", "Processing", "Failed"];

const Transactions = ({ navTab = "transactions" }) => {
  const { user, updateUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawCategory = searchParams.get("category") || "all";
  const category = CATEGORY_TABS.some((tab) => tab.key === rawCategory)
    ? rawCategory
    : "all";

  const [statusFilter, setStatusFilter] = useState("All Status");
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [balance, setBalance] = useState(() => Number(user?.balance ?? 0));

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const statusParam =
      statusFilter === "All Status" ? "all" : statusFilter.toLowerCase();

    apiClient
      .get("/transactions", {
        params: { category, status: statusParam, page: 1, limit: 20 },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (!active) return;
        setTransactions(Array.isArray(data?.data) ? data.data : []);
        if (data?.pagination) {
          setPagination(data.pagination);
        }
        if (typeof data?.balance === "number") {
          setBalance(data.balance);
          updateUser({ balance: data.balance });
        }
        setError("");
      })
      .catch((err) => {
        if (!active || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") {
          return;
        }
        setError(getApiErrorMessage(err, "Failed to load transactions."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [category, statusFilter, updateUser]);

  const handleRetry = async () => {
    setError("");
    setLoading(true);
    try {
      const statusParam =
        statusFilter === "All Status" ? "all" : statusFilter.toLowerCase();
      const { data } = await apiClient.get("/transactions", {
        params: { category, status: statusParam, page: 1, limit: 20 },
      });
      setTransactions(Array.isArray(data?.data) ? data.data : []);
      if (data?.pagination) {
        setPagination(data.pagination);
      }
      if (typeof data?.balance === "number") {
        setBalance(data.balance);
        updateUser({ balance: data.balance });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load transactions."));
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMore = async () => {
    if (loadingMore || pagination.page >= pagination.pages) return;
    setLoadingMore(true);
    try {
      const nextPage = pagination.page + 1;
      const statusParam =
        statusFilter === "All Status" ? "all" : statusFilter.toLowerCase();
      const { data } = await apiClient.get("/transactions", {
        params: { category, status: statusParam, page: nextPage, limit: 20 },
      });
      if (Array.isArray(data?.data)) {
        setTransactions((prev) => [...prev, ...data.data]);
      }
      if (data?.pagination) {
        setPagination(data.pagination);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load more transactions."));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCategoryChange = (nextCategory) => {
    setLoading(true);
    if (nextCategory === "all") {
      setSearchParams({});
    } else {
      setSearchParams({ category: nextCategory });
    }
  };

  const handleStatusChange = (nextStatus) => {
    if (nextStatus === statusFilter) return;
    setLoading(true);
    setStatusFilter(nextStatus);
  };

  const displayBalance = Number.isFinite(balance) ? balance : Number(user?.balance ?? 0);

  return (
    <div className="wallet-page">
      <main className="wallet-shell">
        <header className="wallet-page-header">
          <h1 className="wallet-page-title">Transactions</h1>
          <span className="wallet-balance-pill">Bal: ₹{formatInr(displayBalance)}</span>
        </header>

        <div className="wallet-segment-bar" role="tablist" aria-label="Transaction Type">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={category === tab.key}
              className={`wallet-segment-btn ${category === tab.key ? "active" : ""}`}
              onClick={() => handleCategoryChange(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="wallet-filter-row" aria-label="Status Filter">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              className={`wallet-filter-pill ${statusFilter === status ? "active" : ""}`}
              onClick={() => handleStatusChange(status)}
            >
              {status}
            </button>
          ))}
        </div>

        {error && (
          <div className="wallet-retry-banner" role="alert">
            <span>{error}</span>
            <button type="button" className="wallet-retry-btn" onClick={handleRetry}>
              Retry
            </button>
          </div>
        )}

        <div className="wallet-section-row">
          <h2 className="wallet-section-title">Wallet History</h2>
          <span className="wallet-section-count">
            {pagination.total || transactions.length} transactions
          </span>
        </div>

        <section className="wallet-card" aria-label="Wallet History">
          {loading ? (
            [1, 2, 3, 4].map((row) => (
              <div key={row} className="wallet-skeleton-row">
                <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                  <div
                    className="wallet-skeleton-bar"
                    style={{ width: 38, height: 38, borderRadius: "50%" }}
                  />
                  <div>
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 120, height: 13, marginBottom: 6 }}
                    />
                    <div
                      className="wallet-skeleton-bar"
                      style={{ width: 96, height: 10 }}
                    />
                  </div>
                </div>
                <div
                  className="wallet-skeleton-bar"
                  style={{ width: 70, height: 14 }}
                />
              </div>
            ))
          ) : transactions.length === 0 ? (
            <div className="wallet-empty-state">
              No transactions match the selected filter.
            </div>
          ) : (
            transactions.map((tx) => (
              <Link
                key={tx.id}
                to={`/dashboard/transactions/${encodeURIComponent(tx.id)}`}
                className="wallet-tx-row"
              >
                <div className="wallet-tx-left">
                  <TransactionBadge
                    iconType={resolveTxIconType(tx)}
                    status={tx.status}
                  />
                  <div className="wallet-tx-info">
                    <div className="wallet-tx-title">{tx.title}</div>
                    <div className="wallet-tx-meta">
                      #{tx.id} · {formatShortDate(tx.createdAt)}
                    </div>
                  </div>
                </div>

                <div className="wallet-tx-right">
                  <div
                    className={`wallet-tx-amount ${
                      tx.sign === "+"
                        ? "positive"
                        : tx.status === "Failed"
                        ? "muted"
                        : ""
                    }`}
                  >
                    {tx.sign}₹{formatInr(tx.amount)}
                  </div>
                  <span
                    className={`wallet-status-pill ${String(
                      tx.status || "pending"
                    ).toLowerCase()}`}
                  >
                    {tx.status}
                  </span>
                </div>
              </Link>
            ))
          )}
        </section>

        {!loading && pagination.page < pagination.pages && (
          <div style={{ marginTop: 14 }}>
            <button
              type="button"
              className="wallet-btn-soft"
              onClick={handleLoadMore}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading more..." : "Load More Transactions"}
            </button>
          </div>
        )}

        <WalletBottomNav active={navTab} />
      </main>
    </div>
  );
};

export default Transactions;
