export const INITIAL_WALLET_BALANCE = 25450.0;

export const WALLET_TRANSACTIONS = [
  {
    id: "ZT9081245",
    title: "UPI Pay In",
    homeTitle: "UPI Pay In",
    category: "payin",
    amount: 5000,
    sign: "+",
    status: "Completed",
    shortDate: "29 Nov, 11:20 AM",
    fullDate: "29 Nov 2026, 11:20 AM",
    method: "UPI Instant (GPay)",
    referenceLabel: "UPI Reference",
    referenceValue: "433490128841",
    fee: "₹0.00",
    feeHighlight: true,
    iconType: "down",
  },
  {
    id: "ZT10021",
    title: "Payout Settlement",
    homeTitle: "Payout #ZT10021",
    category: "payout",
    amount: 2000,
    sign: "-",
    status: "Pending",
    shortDate: "29 Nov, 09:45 AM",
    fullDate: "29 Nov 2026, 09:45 AM",
    method: "IMPS Bank Settlement",
    referenceLabel: "UTR Reference",
    referenceValue: "991204451209",
    fee: "₹0.00",
    feeHighlight: true,
    iconType: "up",
  },
  {
    id: "ZT8841201",
    title: "USDT TRC20 Deposit",
    homeTitle: "USDT TRC20 Deposit",
    category: "usdt",
    amount: 12450,
    sign: "+",
    status: "Completed",
    shortDate: "28 Nov, 06:12 PM",
    fullDate: "28 Nov 2026, 06:12 PM",
    method: "USDT TRC20 Network",
    referenceLabel: "TxID Hash",
    referenceValue: "7f9a...c481e902",
    fee: "1 USDT",
    feeHighlight: false,
    iconType: "usdt",
  },
  {
    id: "WD40912",
    title: "Bank Payout",
    homeTitle: "Bank Payout",
    category: "payout",
    amount: 8500,
    sign: "-",
    status: "Completed",
    shortDate: "28 Nov, 01:10 PM",
    fullDate: "28 Nov 2026, 01:10 PM",
    method: "NEFT Bank Transfer",
    referenceLabel: "Bank Reference",
    referenceValue: "HDFCN40912872",
    fee: "₹5.00",
    feeHighlight: false,
    iconType: "up",
  },
  {
    id: "ZT8011932",
    title: "QR Deposit",
    homeTitle: "QR Deposit",
    category: "payin",
    amount: 2000,
    sign: "+",
    status: "Completed",
    shortDate: "27 Nov, 08:30 PM",
    fullDate: "27 Nov 2026, 08:30 PM",
    method: "Dynamic UPI QR",
    referenceLabel: "UPI Reference",
    referenceValue: "433219801122",
    fee: "₹0.00",
    feeHighlight: true,
    iconType: "qr",
  },
  {
    id: "ZT7719204",
    title: "IMPS Bank Transfer",
    homeTitle: "IMPS Bank Transfer",
    category: "payout",
    amount: 1500,
    sign: "",
    status: "Failed",
    shortDate: "27 Nov, 04:05 PM",
    fullDate: "27 Nov 2026, 04:05 PM",
    method: "IMPS Instant Payout",
    referenceLabel: "Reference ID",
    referenceValue: "433100991234",
    fee: "₹0.00",
    feeHighlight: true,
    iconType: "alert",
  },
];

export const formatInr = (value) =>
  new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

export const formatShortDate = (isoDate) => {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

export const formatFullDate = (isoDate) => {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return String(isoDate);
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

export const resolveTxIconType = (tx) => {
  if (!tx) return "down";
  if (tx.iconType) return tx.iconType;
  if (tx.status === "Failed") return "alert";
  if (tx.category === "usdt") return "usdt";
  if (tx.category === "payout") return "up";
  return "down";
};
