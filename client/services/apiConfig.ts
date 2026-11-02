/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Detect if executing inside a Capacitor Android or iOS native app container
 */
export const isCapacitor = (): boolean => {
  return (
    typeof window !== 'undefined' &&
    (Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:' ||
      (window.location.hostname === 'localhost' && !window.location.port))
  );
};

/**
 * Dynamically resolves the API Base URL based on environment:
 * - On Web (browser): uses relative path `/api/v1` to prevent CORS issues and preserve same-origin requests.
 * - On Capacitor Native (Android/iOS APK): uses the production absolute URL `https://metafirm.app/api/v1` (or VITE_API_BASE_URL)
 *   so fetch calls reach the remote Railway backend instead of failing inside the local WebView.
 */
export const getApiBaseUrl = (): string => {
  // 1. Detect if executing inside a Capacitor Android or iOS native app container
  if (isCapacitor()) {
    const envBaseUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL;
    if (envBaseUrl) {
      const cleanBase = envBaseUrl.trim().replace(/\/$/, '');
      return cleanBase.endsWith('/api/v1') ? cleanBase : `${cleanBase}/api/v1`;
    }
    // Default fallback remote backend for Capacitor APK
    return 'https://api.metafirm.app/api/v1';
  }

  // 2. Web app hosted on external static frontend (e.g. metafirm.app domain or *.vercel.app)
  if (typeof window !== 'undefined' && (window.location.hostname.includes('metafirm.app') || window.location.hostname.endsWith('.vercel.app'))) {
    const envBaseUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL;
    if (envBaseUrl) {
      const cleanBase = envBaseUrl.trim().replace(/\/$/, '');
      return cleanBase.endsWith('/api/v1') ? cleanBase : `${cleanBase}/api/v1`;
    }
    return 'https://api.metafirm.app/api/v1';
  }

  // 3. Web app running with co-located full-stack Express backend (AI Studio Cloud Run *.run.app, localhost, etc.)
  // Always use same-origin relative path `/api/v1` so requests route directly to the active Express server
  return '/api/v1';
};

export const API_BASE_URL = getApiBaseUrl();

/**
 * Utility to format endpoint URLs correctly regardless of leading slashes or full path prefix.
 */
export const getApiUrl = (endpoint: string): string => {
  const baseUrl = getApiBaseUrl();
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (cleanEndpoint.startsWith('/api/v1')) {
    const subPath = cleanEndpoint.slice(7);
    return `${baseUrl}${subPath.startsWith('/') ? subPath : `/${subPath}`}`;
  }
  return `${baseUrl}${cleanEndpoint}`;
};
