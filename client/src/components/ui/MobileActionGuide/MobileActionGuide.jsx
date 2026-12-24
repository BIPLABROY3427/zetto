import { useCallback, useEffect, useState } from 'react';
import { FiArrowRight, FiX, FiZap } from 'react-icons/fi';
import './MobileActionGuide.css';

export const PAYIN_GUIDE_SEEN_KEY = 'getway_payin_guide_seen';
export const PAYOUT_GUIDE_SEEN_KEY = 'getway_payout_guide_seen';
export const API_DOCS_GUIDE_SEEN_KEY = 'getway_api_docs_guide_seen';

const isMobileGuidePending = (storageKey) => {
  if (typeof window === 'undefined' || window.innerWidth > 1024) return false;
  try {
    return localStorage.getItem(storageKey) !== '1';
  } catch {
    return false;
  }
};

export const useMobileGuide = (storageKey) => {
  const [showGuide, setShowGuide] = useState(() => isMobileGuidePending(storageKey));

  useEffect(() => {
    const syncViewport = () => setShowGuide(isMobileGuidePending(storageKey));
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, [storageKey]);

  const dismissGuide = useCallback(() => {
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // Ignore storage quota errors
    }
    setShowGuide(false);
  }, [storageKey]);

  return { showGuide, dismissGuide };
};

const MobileActionGuideBanner = ({
  show,
  badge = 'First Step Guide',
  title,
  description,
  ctaLabel,
  onAction,
  onDismiss,
}) => {
  if (!show) return null;

  return (
    <div className="mobile-guide-banner" role="region" aria-label={title}>
      <div className="mobile-guide-banner-top">
        <span className="mobile-guide-badge">
          <FiZap /> {badge}
        </span>
        <button
          type="button"
          className="mobile-guide-close"
          onClick={onDismiss}
          aria-label="Dismiss guide"
        >
          <FiX />
        </button>
      </div>
      <div className="mobile-guide-title">{title}</div>
      <p className="mobile-guide-desc">{description}</p>
      <div className="mobile-guide-actions">
        <button
          type="button"
          className="mobile-guide-cta"
          onClick={() => {
            onDismiss();
            onAction();
          }}
        >
          {ctaLabel} <FiArrowRight />
        </button>
        <button
          type="button"
          className="mobile-guide-skip"
          onClick={onDismiss}
        >
          Got it
        </button>
      </div>
    </div>
  );
};

export default MobileActionGuideBanner;
