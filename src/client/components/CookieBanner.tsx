import { useState } from 'react';
import {
  getCookieConsent,
  setCookieConsent,
  type CookieConsentChoice,
} from '../utils/analytics.ts';

interface CookieBannerProps {
  onNavigate: (path: string) => void;
  onConsentChanged?: (choice: CookieConsentChoice) => void;
}

export function CookieBanner({ onNavigate, onConsentChanged }: CookieBannerProps) {
  const [choice, setChoice] = useState<CookieConsentChoice | null>(() => getCookieConsent());

  if (choice !== null) {
    return null;
  }

  function handleSelect(next: CookieConsentChoice) {
    setCookieConsent(next);
    setChoice(next);
    onConsentChanged?.(next);
  }

  return (
    <aside className="cookie-banner" role="dialog" aria-label="Cookie and storage preferences">
      <div className="cookie-banner-content">
        <p className="cookie-banner-title">Cookie &amp; Local Storage Preferences</p>
        <p className="cookie-banner-text">
          SkillPath uses essential local storage to keep you signed in securely. With your
          permission, we also record privacy-friendly first-party page views (zero third-party
          trackers). Read our{' '}
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/privacy');
            }}
          >
            Privacy Policy
          </a>
          .
        </p>
      </div>
      <div className="cookie-banner-actions">
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => handleSelect('essential')}
        >
          Essential Only
        </button>
        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={() => handleSelect('all')}
        >
          Accept All
        </button>
      </div>
    </aside>
  );
}
