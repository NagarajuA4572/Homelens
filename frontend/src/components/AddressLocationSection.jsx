import { isValidCoordinates } from '../utils/googleMapsLoader';

export default function AddressLocationSection({
  title = '5. Location & Complete Address',
  values,
  onFieldChange,
  onOpenMapModal,
  onRemoveMapLocation,
  addressMismatch = false,
  onRetainCoordinates,
}) {
  const hasPinnedLocation = isValidCoordinates(values.latitude, values.longitude);

  const buildAddressQuery = () =>
    [values.address, values.city, values.state, values.postalCode]
      .filter((part) => part && part.trim().length > 0)
      .join(', ');

  return (
    <div className="form-section-card">
      <div className="address-section-header">
        <h3>{title}</h3>
        <button
          type="button"
          className="gmaps-trigger-btn"
          onClick={() => onOpenMapModal(buildAddressQuery())}
        >
          📍 {hasPinnedLocation ? 'Change Google Maps Location' : 'Add Location from Google Maps'}
        </button>
      </div>

      {/* Pinned Google Maps Status Card */}
      {hasPinnedLocation && (
        <div className="pinned-location-card">
          <div className="pinned-location-info">
            <div className="pinned-location-title">
              <span className="pinned-badge">✓ Google Maps Location Pinned</span>
              <span className="pinned-coords">
                {Number(values.latitude).toFixed(6)}, {Number(values.longitude).toFixed(6)}
              </span>
            </div>
            {values.formattedAddress && (
              <p className="pinned-formatted-addr">{values.formattedAddress}</p>
            )}
          </div>
          <div className="pinned-location-actions">
            <button
              type="button"
              className="secondary-button btn-sm"
              onClick={() => onOpenMapModal(buildAddressQuery())}
            >
              Change Location
            </button>
            <button
              type="button"
              className="danger-outline-btn btn-sm"
              onClick={onRemoveMapLocation}
            >
              Remove Map Location
            </button>
          </div>
        </div>
      )}

      {/* Address-Coordinate Inconsistency Prompt */}
      {hasPinnedLocation && addressMismatch && (
        <div className="address-mismatch-banner">
          <div className="mismatch-text">
            <strong>⚠️ Address modified after pinning map location</strong>
            <p>
              The typed address may no longer match the pinned coordinates ({Number(values.latitude).toFixed(5)},{' '}
              {Number(values.longitude).toFixed(5)}). Would you like to update the map pin or retain existing coordinates?
            </p>
          </div>
          <div className="mismatch-actions">
            <button
              type="button"
              className="primary-button btn-sm"
              onClick={() => onOpenMapModal(buildAddressQuery())}
            >
              Update Map Pin
            </button>
            <button
              type="button"
              className="secondary-button btn-sm"
              onClick={onRetainCoordinates}
            >
              Retain Existing Coordinates
            </button>
          </div>
        </div>
      )}

      <div className="form-grid-2">
        <div className="form-group full-span">
          <label>
            Complete Street Address {hasPinnedLocation ? '(Auto-filled / Optional)' : '*'}
          </label>
          <input
            type="text"
            required={!hasPinnedLocation}
            placeholder={
              hasPinnedLocation
                ? 'Auto-filled from map pin (optional to edit)'
                : 'House/Flat No., Building Name, Street, Landmark'
            }
            value={values.address || ''}
            onChange={(e) => onFieldChange('address', e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>City {hasPinnedLocation ? '(Auto-filled / Optional)' : '*'}</label>
          <input
            type="text"
            required={!hasPinnedLocation}
            placeholder="e.g. Bengaluru"
            value={values.city || ''}
            onChange={(e) => onFieldChange('city', e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>State {hasPinnedLocation ? '(Auto-filled / Optional)' : '*'}</label>
          <input
            type="text"
            required={!hasPinnedLocation}
            placeholder="e.g. Karnataka"
            value={values.state || ''}
            onChange={(e) => onFieldChange('state', e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>PIN / Postal Code</label>
          <input
            type="text"
            placeholder="e.g. 560001"
            value={values.postalCode || ''}
            onChange={(e) => onFieldChange('postalCode', e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
