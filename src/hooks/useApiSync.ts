/**
 * useApiSync — Fetches live data from the MySQL API and syncs it into
 * localStorage so that StoreService.getPoojas() / getTours() etc. always
 * returns up-to-date database content, NOT stale initialData.ts defaults.
 *
 * Called ONCE at App root on mount. Every page automatically picks up the
 * fresh data because they read from localStorage via StoreService.
 */

import { useEffect } from 'react';
import { StoreService } from '../services/store';

const KEYS = {
  POOJAS: 'aastha_poojas',
  TOURS: 'aastha_tours',
  DESTINATIONS: 'aastha_destinations',
  BLOGS: 'aastha_blogs',
  FAQS: 'aastha_faqs',
  SETTINGS: 'aastha_settings',
  GALLERY: 'aastha_gallery',
  DARSHAN: 'aastha_darshan_items',
  TESTIMONIALS: 'aastha_testimonials',
  LEADS: 'aastha_leads',
  STAFF: 'aastha_staff',
  ASTROLOGY_CONSULTATIONS: 'aastha_astrology_consultations',
};

const API_BASE = ''; // same origin — Vite proxies to Express on :3001

async function fetchAndCache(endpoint: string, storageKey: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`);
    if (!res.ok) return false;
    const json = await res.json();

    // API returns { success: true, data: [...] } or { success: true, data: {...} }
    if (json.success && json.data !== undefined) {
      localStorage.setItem(storageKey, JSON.stringify(json.data));
      return true;
    }
  } catch (err) {
    console.warn(`[ApiSync] Could not fetch ${endpoint}:`, err);
  }
  return false;
}

/**
 * Force a full page re-render after sync by dispatching a custom event.
 * Pages that subscribe to window events (or are on React re-render cycle)
 * will pick up localStorage changes.
 */
function dispatchSyncEvent() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aastha:data-synced'));
  }
}

export function useApiSync() {
  useEffect(() => {
    let cancelled = false;
    const isAdminPath =
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/dashboard'));
    const suffix = isAdminPath ? '?all=true' : '';

    async function syncAll() {
      const results = await Promise.all([
        fetchAndCache(`/api/poojas${suffix}`, KEYS.POOJAS),
        fetchAndCache(`/api/tours${suffix}`, KEYS.TOURS).then((ok) => {
          if (ok) StoreService.getTours(false);
          return ok;
        }),
        fetchAndCache(`/api/destinations${suffix}`, KEYS.DESTINATIONS),
        fetchAndCache(`/api/blogs${suffix}`, KEYS.BLOGS),
        fetchAndCache(`/api/faqs${suffix}`, KEYS.FAQS),
        fetchAndCache('/api/settings', KEYS.SETTINGS),
        fetchAndCache(`/api/gallery${suffix}`, KEYS.GALLERY),
        fetchAndCache(`/api/darshan${suffix}`, KEYS.DARSHAN),
        fetchAndCache(`/api/testimonials${suffix}`, KEYS.TESTIMONIALS),
      ]);

      if (!cancelled && results.some(Boolean)) {
        dispatchSyncEvent();
      }
    }

    // Sync immediately inside admin workspace; defer on public routes so initial paint & LCP stay unblocked
    if (isAdminPath) {
      syncAll();
      return () => {
        cancelled = true;
      };
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let idleId: number | undefined;
    const startDeferred = () => {
      timeoutId = setTimeout(() => {
        if (!cancelled) syncAll();
      }, 1500);
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = (window as any).requestIdleCallback(startDeferred, { timeout: 2000 });
    } else {
      startDeferred();
    }

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
      if (idleId !== undefined && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        (window as any).cancelIdleCallback(idleId);
      }
    };
  }, []);
}
