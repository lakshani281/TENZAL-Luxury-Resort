/**
 * TENZAL Luxury Resort — Destinations API Service Client
 * Connects Mobile Explore screens to live backend /api/destinations endpoints.
 */

import { apiRequest } from './apiConfig';

const LOCAL_DESTINATION_IMAGES = {
  "lipton's seat": require('../assets/images/destinations/liptons-seat.jpg'),
  'dambatenne tea factory': require('../assets/images/destinations/dambatenne-tea-factory.jpg'),
  'adisham bungalow': require('../assets/images/destinations/adisham-bungalow.jpg'),
  'haputale railway station': require('../assets/images/destinations/haputale-railway.jpg'),
  'diyaluma falls': require('../assets/images/destinations/diyaluma-falls.jpg'),
  'bambarakanda falls': require('../assets/images/destinations/bambarakanda-falls.jpg'),
};

const DEFAULT_FALLBACK_IMAGE = require('../assets/images/destinations/liptons-seat.jpg');

export function resolveDestinationImage(dest) {
  if (dest?.image_url && /^https?:\/\//i.test(String(dest.image_url))) {
    return { uri: dest.image_url };
  }
  const key = String(dest?.name || '').trim().toLowerCase();
  if (LOCAL_DESTINATION_IMAGES[key]) {
    return LOCAL_DESTINATION_IMAGES[key];
  }
  return DEFAULT_FALLBACK_IMAGE;
}

export function normalizeDestination(raw) {
  if (!raw) return null;
  const distanceKm = raw.distance_km !== undefined && raw.distance_km !== null ? Number(raw.distance_km) : null;
  return {
    id: String(raw.id),
    name: raw.name || '',
    category: raw.category_name || raw.category || 'Nature',
    category_id: raw.category_id || null,
    location: raw.location || 'Haputale Highlands',
    distance: distanceKm !== null && Number.isFinite(distanceKm) ? `${distanceKm} km` : raw.distance || 'Nearby',
    distance_km: distanceKm,
    description: raw.description || '',
    image: resolveDestinationImage(raw),
    image_url: raw.image_url || null,
    latitude: raw.latitude !== undefined && raw.latitude !== null ? Number(raw.latitude) : 6.768,
    longitude: raw.longitude !== undefined && raw.longitude !== null ? Number(raw.longitude) : 80.958,
  };
}

export async function getDestinationCategories() {
  const json = await apiRequest('/api/destinations/categories', { method: 'GET' });
  return Array.isArray(json?.data) ? json.data : [];
}

export async function getDestinations({ search, categoryId, limit = 50, page = 1 } = {}) {
  const params = [`limit=${Math.min(50, Math.max(1, Number(limit) || 50))}`, `page=${Math.max(1, Number(page) || 1)}`];
  if (search && String(search).trim()) {
    params.push(`search=${encodeURIComponent(String(search).trim())}`);
  }
  if (categoryId) {
    params.push(`categoryId=${encodeURIComponent(String(categoryId))}`);
  }

  const json = await apiRequest(`/api/destinations?${params.join('&')}`, { method: 'GET' });
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.map(normalizeDestination).filter(Boolean);
}

export async function getDestinationById(id) {
  if (!id) throw new Error('Destination ID is required.');
  const json = await apiRequest(`/api/destinations/${encodeURIComponent(String(id))}`, { method: 'GET' });
  if (!json?.data) throw new Error('Destination not found.');
  return normalizeDestination(json.data);
}

export default {
  resolveDestinationImage,
  normalizeDestination,
  getDestinationCategories,
  getDestinations,
  getDestinationById,
};
