import { useEffect, useRef, useState } from 'react';
import {
  isValidCoordinates,
  loadGoogleMapsApi,
  parseGoogleLocationResult,
} from '../utils/googleMapsLoader';

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };

export default function GoogleMapsLocationModal({
  isOpen,
  onClose,
  onConfirm,
  initialLatitude,
  initialLongitude,
  initialSearchText = '',
  existingAddress = {},
  hasManualEdits = false,
}) {
  const mapContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const geocoderRef = useRef(null);
  const autocompleteRef = useRef(null);

  const [loadingMap, setLoadingMap] = useState(true);
  const [mapError, setMapError] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [searchText, setSearchText] = useState(initialSearchText || '');
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [overwriteConsent, setOverwriteConsent] = useState(false);

  const hasManualConflicts = Boolean(
    hasManualEdits &&
      selectedLocation &&
      ((existingAddress.address?.trim() &&
        selectedLocation.suggestedAddress &&
        existingAddress.address.trim().toLowerCase() !==
          selectedLocation.suggestedAddress.toLowerCase()) ||
        (existingAddress.city?.trim() &&
          selectedLocation.city &&
          existingAddress.city.trim().toLowerCase() !==
            selectedLocation.city.toLowerCase()) ||
        (existingAddress.state?.trim() &&
          selectedLocation.state &&
          existingAddress.state.trim().toLowerCase() !==
            selectedLocation.state.toLowerCase()) ||
        (existingAddress.postalCode?.trim() &&
          selectedLocation.postalCode &&
          existingAddress.postalCode.trim().toLowerCase() !==
            selectedLocation.postalCode.toLowerCase()))
  );

  // Reverse geocode lat/lng using Google Maps Geocoding API
  const reverseGeocodeCoords = (lat, lng, fallbackPlace = null) => {
    if (!geocoderRef.current) return;
    setGeocoding(true);

    geocoderRef.current.geocode(
      { location: { lat, lng } },
      (results, status) => {
        setGeocoding(false);
        if (status === 'OK' && results && results.length > 0) {
          const parsed = parseGoogleLocationResult(results[0], lat, lng);
          if (fallbackPlace?.name && !parsed.streetBuilding) {
            parsed.streetBuilding = fallbackPlace.name;
          }
          if (fallbackPlace?.place_id && !parsed.googlePlaceId) {
            parsed.googlePlaceId = fallbackPlace.place_id;
          }
          setSelectedLocation(parsed);
        } else if (fallbackPlace) {
          const parsed = parseGoogleLocationResult(fallbackPlace, lat, lng);
          setSelectedLocation(parsed);
        } else {
          setSelectedLocation({
            latitude: parseFloat(Number(lat).toFixed(6)),
            longitude: parseFloat(Number(lng).toFixed(6)),
            formattedAddress: '',
            streetBuilding: '',
            locality: '',
            city: '',
            district: '',
            state: '',
            country: '',
            postalCode: '',
            googlePlaceId: '',
            suggestedAddress: '',
          });
        }
      }
    );
  };

  // Place or move marker and center map
  const placeMarkerAt = (lat, lng, zoomLevel = null) => {
    if (!mapRef.current || !window.google?.maps) return;
    const position = { lat: Number(lat), lng: Number(lng) };

    if (!markerRef.current) {
      markerRef.current = new window.google.maps.Marker({
        position,
        map: mapRef.current,
        draggable: true,
        animation: window.google.maps.Animation.DROP,
        title: 'Drag to adjust exact property location',
      });

      markerRef.current.addListener('dragend', (dragEvent) => {
        const draggedLat = dragEvent.latLng.lat();
        const draggedLng = dragEvent.latLng.lng();
        reverseGeocodeCoords(draggedLat, draggedLng);
      });
    } else {
      markerRef.current.setPosition(position);
    }

    mapRef.current.panTo(position);
    if (zoomLevel) {
      mapRef.current.setZoom(zoomLevel);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoadingMap(true);
    setMapError('');
    setOverwriteConsent(false);
    setSearchText(initialSearchText || '');

    loadGoogleMapsApi()
      .then((maps) => {
        if (cancelled || !mapContainerRef.current) return;

        const hasInitial = isValidCoordinates(initialLatitude, initialLongitude);
        const startCenter = hasInitial
          ? { lat: Number(initialLatitude), lng: Number(initialLongitude) }
          : DEFAULT_CENTER;

        const map = new maps.Map(mapContainerRef.current, {
          center: startCenter,
          zoom: hasInitial ? 15 : 11,
          mapTypeControl: true,
          streetViewControl: false,
          fullscreenControl: true,
          zoomControl: true,
        });

        setTimeout(() => {
          if (!cancelled && mapRef.current && window.google?.maps?.event) {
            window.google.maps.event.trigger(mapRef.current, 'resize');
          }
        }, 120);

        mapRef.current = map;
        geocoderRef.current = new maps.Geocoder();

        // Click on map to select location
        map.addListener('click', (e) => {
          const clickedLat = e.latLng.lat();
          const clickedLng = e.latLng.lng();
          placeMarkerAt(clickedLat, clickedLng);
          reverseGeocodeCoords(clickedLat, clickedLng);
        });

        // Wire Google Places Autocomplete
        if (searchInputRef.current && maps.places?.Autocomplete) {
          const autocomplete = new maps.places.Autocomplete(searchInputRef.current, {
            fields: ['address_components', 'formatted_address', 'geometry', 'name', 'place_id', 'types'],
          });
          autocomplete.bindTo('bounds', map);
          autocompleteRef.current = autocomplete;

          autocomplete.addListener('place_changed', () => {
            const place = autocomplete.getPlace();
            if (!place || !place.geometry || !place.geometry.location) {
              return;
            }
            const lat = place.geometry.location.lat();
            const lng = place.geometry.location.lng();

            if (place.geometry.viewport) {
              map.fitBounds(place.geometry.viewport);
            } else {
              map.setCenter({ lat, lng });
              map.setZoom(17);
            }

            placeMarkerAt(lat, lng);
            const parsed = parseGoogleLocationResult(place, lat, lng);
            setSelectedLocation(parsed);
            if (place.formatted_address) {
              setSearchText(place.formatted_address);
            }
          });
        }

        if (hasInitial) {
          placeMarkerAt(startCenter.lat, startCenter.lng, 16);
          reverseGeocodeCoords(startCenter.lat, startCenter.lng);
        } else if (initialSearchText?.trim()) {
          // Automatically focus map if owner updated address text and clicked Update Map Pin
          geocoderRef.current.geocode({ address: initialSearchText.trim() }, (results, status) => {
            if (!cancelled && status === 'OK' && results?.[0]?.geometry?.location) {
              const loc = results[0].geometry.location;
              placeMarkerAt(loc.lat(), loc.lng(), 16);
              setSelectedLocation(parseGoogleLocationResult(results[0], loc.lat(), loc.lng()));
            }
          });
        }

        setLoadingMap(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadingMap(false);
        setMapError(
          err?.message ||
            'Google Maps could not be loaded. Manual address entry remains fully functional.'
        );
      });

    return () => {
      cancelled = true;
      if (markerRef.current) {
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
      if (autocompleteRef.current && window.google?.maps?.event) {
        window.google.maps.event.clearInstanceListeners(autocompleteRef.current);
        autocompleteRef.current = null;
      }
      mapRef.current = null;
      geocoderRef.current = null;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleManualSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchText.trim() || !geocoderRef.current) return;

    setGeocoding(true);
    geocoderRef.current.geocode({ address: searchText.trim() }, (results, status) => {
      setGeocoding(false);
      if (status === 'OK' && results && results.length > 0) {
        const result = results[0];
        const lat = result.geometry.location.lat();
        const lng = result.geometry.location.lng();
        placeMarkerAt(lat, lng, 16);
        setSelectedLocation(parseGoogleLocationResult(result, lat, lng));
      } else {
        setMapError('No matching location found for that query. Try selecting a suggestion or clicking on the map.');
      }
    });
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setMapError('Geolocation is not supported by your browser.');
      return;
    }
    setGeocoding(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        placeMarkerAt(latitude, longitude, 17);
        reverseGeocodeCoords(latitude, longitude);
      },
      () => {
        setGeocoding(false);
        setMapError('Could not access your GPS location. Please allow location access or search/click on the map.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleConfirm = () => {
    if (!selectedLocation || !isValidCoordinates(selectedLocation.latitude, selectedLocation.longitude)) {
      return;
    }
    const shouldOverwrite = !hasManualConflicts || overwriteConsent;
    onConfirm(selectedLocation, { overwriteExisting: shouldOverwrite });
  };

  return (
    <div className="modal-overlay gmaps-modal-overlay" onClick={onClose}>
      <div
        className="modal-content gmaps-location-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>📍 Pin Property Location on Google Maps</h2>
            <p className="gmaps-modal-subtitle">
              Search an address or click on the map and drag the pin to mark the exact house location.
            </p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close map modal">
            ✕
          </button>
        </div>

        {mapError && (
          <div className="gmaps-error-banner">
            <div>
              <strong>Google Maps Notice:</strong> {mapError}
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setMapError('')}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Search & Geolocation Bar */}
        <div className="gmaps-search-toolbar">
          <form onSubmit={handleManualSearchSubmit} className="gmaps-search-form">
            <input
              ref={searchInputRef}
              type="text"
              className="gmaps-autocomplete-input"
              placeholder="Search address, locality, building, or landmark..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              disabled={Boolean(mapError && loadingMap)}
            />
            <button
              type="submit"
              className="primary-button gmaps-find-btn"
              disabled={loadingMap || geocoding}
            >
              {geocoding ? 'Locating…' : '🔍 Search'}
            </button>
          </form>

          <button
            type="button"
            className="secondary-button gmaps-gps-btn"
            onClick={handleUseCurrentLocation}
            disabled={loadingMap || geocoding}
            title="Center map on your current device location"
          >
            🎯 Current Location
          </button>
        </div>

        {/* Map Canvas */}
        <div className="gmaps-canvas-wrapper">
          {loadingMap && !mapError && (
            <div className="gmaps-loading-overlay">
              <div className="spinner"></div>
              <p>Loading Google Maps…</p>
            </div>
          )}

          {mapError && !mapRef.current ? (
            <div className="gmaps-unavailable-box">
              <span className="unavailable-icon">🗺️</span>
              <h3>Google Maps is Unavailable</h3>
              <p>{mapError}</p>
              <p className="unavailable-sub">
                You can close this window and continue entering the property address manually.
              </p>
              <button type="button" className="primary-button" onClick={onClose}>
                Continue with Manual Address
              </button>
            </div>
          ) : (
            <div ref={mapContainerRef} className="gmaps-canvas" />
          )}
        </div>

        {/* Retrieved Address Preview Before Confirmation */}
        <div className="gmaps-preview-panel">
          {selectedLocation ? (
            <>
              <div className="gmaps-preview-header">
                <strong>📌 Selected Location Details</strong>
                <span className="coords-badge">
                  Lat: {selectedLocation.latitude}, Lng: {selectedLocation.longitude}
                </span>
              </div>

              {selectedLocation.formattedAddress && (
                <p className="gmaps-formatted-address">
                  {selectedLocation.formattedAddress}
                </p>
              )}

              <div className="gmaps-extracted-grid">
                <div>
                  <span className="extract-label">Street / Building</span>
                  <span className="extract-val">{selectedLocation.streetBuilding || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">Locality / Area</span>
                  <span className="extract-val">{selectedLocation.locality || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">City</span>
                  <span className="extract-val">{selectedLocation.city || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">District</span>
                  <span className="extract-val">{selectedLocation.district || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">State</span>
                  <span className="extract-val">{selectedLocation.state || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">Country</span>
                  <span className="extract-val">{selectedLocation.country || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">Postal Code</span>
                  <span className="extract-val">{selectedLocation.postalCode || '—'}</span>
                </div>
                <div>
                  <span className="extract-label">Google Place ID</span>
                  <span className="extract-val place-id-val">
                    {selectedLocation.googlePlaceId || '—'}
                  </span>
                </div>
              </div>

              {hasManualConflicts && (
                <div className="gmaps-overwrite-consent-box">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={overwriteConsent}
                      onChange={(e) => setOverwriteConsent(e.target.checked)}
                    />
                    <span>
                      <strong>Overwrite manually entered address fields</strong> with the Google Maps address above
                      (uncheck to keep your typed address and save only empty fields + map coordinates).
                    </span>
                  </label>
                </div>
              )}
            </>
          ) : (
            <div className="gmaps-preview-empty">
              👆 Search above, click anywhere on the map, or drag the marker to preview the address before confirming.
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="gmaps-modal-footer">
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!selectedLocation || geocoding}
            onClick={handleConfirm}
          >
            ✓ Confirm Location
          </button>
        </div>
      </div>
    </div>
  );
}
