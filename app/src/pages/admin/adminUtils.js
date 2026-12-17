import { SERVER_BASE } from "../../services/apiClient";

export const formatInr = (val) =>
  new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val || 0));

export const resolveMediaUrl = (url) => {
  if (!url) return "";
  const raw = String(url).trim();
  if (!raw) return "";
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("data:") ||
    raw.startsWith("blob:")
  ) {
    return raw;
  }
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  return SERVER_BASE ? `${SERVER_BASE}${normalized}` : normalized;
};
