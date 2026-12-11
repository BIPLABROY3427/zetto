import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import QRCode from "qrcode";

export const WalletBackButton = ({ fallbackTo = "/dashboard" }) => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      className="wallet-icon-btn"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(fallbackTo))}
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
  );
};

export const TransactionBadge = ({ iconType, status }) => {
  const tone =
    status === "Failed"
      ? "red"
      : status === "Pending"
      ? "amber"
      : status === "Processing" || iconType === "usdt"
      ? "indigo"
      : "green";

  return (
    <span className={`wallet-tx-badge ${tone}`} aria-hidden="true">
      {iconType === "down" && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 5V19M12 19L6.5 13.5M12 19L17.5 13.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {iconType === "up" && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 19V5M12 5L6.5 10.5M12 5L17.5 10.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {iconType === "usdt" && <UsdtHexIcon />}
      {iconType === "qr" && <QrSmallIcon />}
      {iconType === "alert" && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
          <path d="M12 8V12.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="12" cy="16" r="1" fill="currentColor" />
        </svg>
      )}
    </span>
  );
};

export const QrSmallIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="4" y="4" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
    <rect x="14" y="4" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
    <rect x="4" y="14" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
    <path
      d="M14 14H17V17H14V14ZM17 17H20V20H17V17ZM14 20H16"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const UsdtHexIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M8.5 9.5H15.5M12 9.5V15.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const isFinderModule = (row, col, size) =>
  (row < 7 && col < 7) ||
  (row < 7 && col >= size - 7) ||
  (row >= size - 7 && col < 7);

export const StylizedQrSvg = ({
  value = "THvGzaGmsjJx2P6sP7XtMEoNzvBjMoaHyj",
  centerLabel = "T",
}) => {
  const { size, modules, centerSize, centerStart } = useMemo(() => {
    const qr = QRCode.create(String(value || ""), {
      errorCorrectionLevel: "H",
    });
    const qrSize = qr.modules.size;
    const badgeModules = 7;
    const start = Math.floor((qrSize - badgeModules) / 2);
    return {
      size: qrSize,
      modules: qr.modules.data,
      centerSize: badgeModules,
      centerStart: start,
    };
  }, [value]);

  const margin = 2;
  const viewSize = size + margin * 2;
  const darkCells = [];
  const finderCells = [];

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!modules[r * size + c]) continue;
      if (
        centerLabel &&
        r >= centerStart &&
        r < centerStart + centerSize &&
        c >= centerStart &&
        c < centerStart + centerSize
      ) {
        continue;
      }

      const cell = (
        <rect
          key={`${r}-${c}`}
          x={c + margin}
          y={r + margin}
          width="1.02"
          height="1.02"
        />
      );

      if (isFinderModule(r, c, size)) {
        finderCells.push(cell);
      } else {
        darkCells.push(cell);
      }
    }
  }

  return (
    <svg
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      width="148"
      height="148"
      shapeRendering="crispEdges"
      aria-label={`QR Code for ${value}`}
    >
      <rect width={viewSize} height={viewSize} fill="#FFFFFF" />
      <g fill="#4F40E8">{finderCells}</g>
      <g fill="#111827">{darkCells}</g>

      {centerLabel && (
        <g shapeRendering="geometricPrecision">
          <rect
            x={centerStart + margin - 0.4}
            y={centerStart + margin - 0.4}
            width={centerSize + 0.8}
            height={centerSize + 0.8}
            rx="1.6"
            fill="#FFFFFF"
          />
          <rect
            x={centerStart + margin + 0.4}
            y={centerStart + margin + 0.4}
            width={centerSize - 0.8}
            height={centerSize - 0.8}
            rx="1.2"
            fill="#4F40E8"
          />
          <text
            x={centerStart + margin + centerSize / 2}
            y={centerStart + margin + centerSize / 2 + 1.3}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="3.8"
            fontWeight="700"
            fontFamily="Inter, sans-serif"
          >
            {centerLabel}
          </text>
        </g>
      )}
    </svg>
  );
};

export const WalletBottomNav = ({ active }) => {
  const items = [
    {
      key: "home",
      label: "Home",
      to: "/dashboard",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <path
            d="M3 10.5L12 3L21 10.5V20C21 20.55 20.55 21 20 21H15V15H9V21H4C3.45 21 3 20.55 3 20V10.5Z"
            fill={active === "home" ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    {
      key: "transactions",
      label: "Transaction",
      to: "/dashboard/transactions",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <path
            d="M7 8H19M19 8L15.5 4.5M19 8L15.5 11.5M17 16H5M5 16L8.5 12.5M5 16L8.5 19.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
    {
      key: "profile",
      label: "Profile",
      to: "/dashboard/profile",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M5 20C5 16.6863 8.13401 14 12 14C15.866 14 19 16.6863 19 20"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      ),
    },
  ];

  return (
    <nav className="wallet-bottom-nav" aria-label="Wallet Navigation">
      {items.map((item) => (
        <Link
          key={item.key}
          to={item.to}
          className={`wallet-nav-item ${active === item.key ? "active" : ""}`}
        >
          {item.icon}
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
};
