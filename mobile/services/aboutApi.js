/**
 * TENZAL Luxury Resort — Resort Editorial (About Us) API Client
 */

import { apiRequest } from './apiConfig';

export async function getAboutUs() {
  const json = await apiRequest('/api/about', { method: 'GET' });
  return json?.data || null;
}

export default {
  getAboutUs,
};
