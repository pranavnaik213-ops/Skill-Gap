import type { AnalyticsEventRecord } from '../../shared/types.ts';
import { apiFetch } from './api.ts';

export const COOKIE_CONSENT_KEY = 'skillpath_cookie_consent';
export type CookieConsentChoice = 'all' | 'essential';

export function getCookieConsent(): CookieConsentChoice | null {
  try {
    const val = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    return val === 'all' || val === 'essential' ? val : null;
  } catch {
    return null;
  }
}

export function setCookieConsent(choice: CookieConsentChoice): void {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
  } catch {
    // Ignore storage errors
  }
}

export async function trackAnalyticsEvent(
  eventName: AnalyticsEventRecord['event_name'],
  path: string,
  label?: string,
): Promise<void> {
  if (getCookieConsent() !== 'all') return;
  try {
    await apiFetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_name: eventName, path, label }),
    });
  } catch {
    // Non-blocking analytics
  }
}
