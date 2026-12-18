-- V4__add_google_maps_location_fields.sql
-- Add optional Google Maps metadata fields while preserving existing latitude/longitude and records

ALTER TABLE properties ADD COLUMN IF NOT EXISTS google_place_id VARCHAR(255);
ALTER TABLE properties ADD COLUMN IF NOT EXISTS formatted_address VARCHAR(500);
