/**
 * Singleton loader and address parser for Google Maps Platform APIs
 * (Maps JavaScript API, Places API, Geocoding API).
 */

let googleMapsLoadPromise = null;
let authFailed = false;

export function getGoogleMapsApiKey() {
  return (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

export function isValidCoordinates(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return false;
  }
  if (lat === '' || lng === '') {
    return false;
  }
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
    return false;
  }
  return numLat >= -90 && numLat <= 90 && numLng >= -180 && numLng <= 180;
}

export function buildGoogleMapsUrl(lat, lng) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

/**
 * Loads the Google Maps JS SDK once per browser session.
 * Rejects cleanly if VITE_GOOGLE_MAPS_API_KEY is missing, invalid, or blocked.
 */
export function loadGoogleMapsApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Maps is only available in a browser environment.'));
  }

  if (authFailed) {
    return Promise.reject(
      new Error('Google Maps authentication failed. Please verify your VITE_GOOGLE_MAPS_API_KEY configuration and API restrictions.')
    );
  }

  if (window.google?.maps?.places && window.google?.maps?.Geocoder) {
    return Promise.resolve(window.google.maps);
  }

  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return Promise.reject(
      new Error('Google Maps API key is not configured (VITE_GOOGLE_MAPS_API_KEY is missing). You can continue using manual address entry.')
    );
  }

  if (googleMapsLoadPromise) {
    return googleMapsLoadPromise;
  }

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      authFailed = true;
      googleMapsLoadPromise = null;
      if (typeof previousAuthFailure === 'function') {
        previousAuthFailure();
      }
      reject(
        new Error('Google Maps failed to authenticate. Check your API key, billing status, or HTTP referrer restrictions.')
      );
    };

    const existingScript = document.querySelector('script[data-homelens-gmaps="true"]');
    if (existingScript) {
      if (window.google?.maps?.places) {
        resolve(window.google.maps);
        return;
      }
      existingScript.addEventListener('load', () => {
        if (window.google?.maps?.places && !authFailed) {
          resolve(window.google.maps);
        } else {
          googleMapsLoadPromise = null;
          reject(new Error('Google Maps libraries did not initialize properly.'));
        }
      });
      existingScript.addEventListener('error', () => {
        googleMapsLoadPromise = null;
        reject(new Error('Unable to load Google Maps script. Check your network connection.'));
      });
      return;
    }

    const callbackName = '__homelensInitGoogleMaps';
    window[callbackName] = () => {
      delete window[callbackName];
      if (authFailed) return;
      if (window.google?.maps?.places) {
        resolve(window.google.maps);
      } else {
        googleMapsLoadPromise = null;
        reject(new Error('Google Maps Places library failed to load.'));
      }
    };

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.dataset.homelensGmaps = 'true';
    script.onerror = () => {
      delete window[callbackName];
      googleMapsLoadPromise = null;
      reject(new Error('Failed to load Google Maps JavaScript API. Manual address entry remains available.'));
    };

    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}

/**
 * Extracts structured address details from a Google Places or Geocoder result.
 */
export function parseGoogleLocationResult(result, latOverride = null, lngOverride = null) {
  if (!result) return null;

  const components = result.address_components || [];
  const getComponent = (types) => {
    const found = components.find((comp) => types.some((type) => comp.types.includes(type)));
    return found ? found.long_name : '';
  };

  const lat =
    latOverride !== null && latOverride !== undefined
      ? Number(latOverride)
      : typeof result.geometry?.location?.lat === 'function'
      ? result.geometry.location.lat()
      : Number(result.geometry?.location?.lat);

  const lng =
    lngOverride !== null && lngOverride !== undefined
      ? Number(lngOverride)
      : typeof result.geometry?.location?.lng === 'function'
      ? result.geometry.location.lng()
      : Number(result.geometry?.location?.lng);

  const streetNumber = getComponent(['street_number']);
  const route = getComponent(['route']);
  const premise = getComponent(['premise', 'subpremise', 'point_of_interest', 'establishment']);
  const placeName = result.name && !result.types?.includes('street_address') ? result.name : '';

  const locality =
    getComponent(['sublocality_level_1', 'sublocality', 'neighborhood', 'sublocality_level_2']) ||
    '';

  const city =
    getComponent(['locality']) ||
    getComponent(['postal_town']) ||
    getComponent(['administrative_area_level_3']) ||
    getComponent(['administrative_area_level_2']) ||
    '';

  const district = getComponent(['administrative_area_level_2', 'administrative_area_level_3']) || '';
  const state = getComponent(['administrative_area_level_1']) || '';
  const country = getComponent(['country']) || '';
  const postalCode = getComponent(['postal_code']) || '';
  const formattedAddress = result.formatted_address || '';
  const googlePlaceId = result.place_id || '';

  const streetParts = [];
  if (placeName && !formattedAddress.startsWith(streetNumber || '__NONE__')) {
    streetParts.push(placeName);
  }
  if (premise && !streetParts.includes(premise)) {
    streetParts.push(premise);
  }
  const roadPart = [streetNumber, route].filter(Boolean).join(' ').trim();
  if (roadPart && !streetParts.includes(roadPart)) {
    streetParts.push(roadPart);
  }
  if (locality && !streetParts.includes(locality)) {
    streetParts.push(locality);
  }

  const streetBuilding = [placeName, premise, roadPart].filter(Boolean).join(', ');
  const suggestedAddress =
    streetParts.join(', ') ||
    (formattedAddress ? formattedAddress.split(',').slice(0, 3).join(',').trim() : '');

  return {
    latitude: Number.isFinite(lat) ? parseFloat(lat.toFixed(6)) : null,
    longitude: Number.isFinite(lng) ? parseFloat(lng.toFixed(6)) : null,
    formattedAddress,
    streetBuilding,
    locality,
    city,
    district,
    state,
    country,
    postalCode,
    googlePlaceId,
    suggestedAddress,
  };
}
