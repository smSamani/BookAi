export const GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

declare global {
  interface Window {
    google?: any;
    __ataGoogleMapsPromise?: Promise<any>;
    __ataGoogleMapsLibraries?: Set<string>;
  }
}

export const loadGoogleMaps = (libraries: string[] = []) => {
  if (window.google?.maps) {
    if (!libraries.includes('places') || window.google.maps.places) return Promise.resolve(window.google);
  }
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error('Missing Google Maps API key.'));
  if (window.__ataGoogleMapsPromise) return window.__ataGoogleMapsPromise;

  const requested = Array.from(new Set(['places', ...libraries])).filter(Boolean);
  window.__ataGoogleMapsLibraries = new Set(requested);
  window.__ataGoogleMapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const params = new URLSearchParams({
      key: GOOGLE_MAPS_KEY,
      v: 'weekly',
      libraries: requested.join(','),
    });
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google);
    script.onerror = () => reject(new Error('Google Maps could not load.'));
    document.head.appendChild(script);
  });
  return window.__ataGoogleMapsPromise;
};
