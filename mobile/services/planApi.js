/**
 * TENZAL Luxury Resort — Plan My Day API Service Client
 * Connects the 5-step itinerary wizard and Saved Plans screen to backend /api/plans.
 */

import { apiRequest } from './apiConfig';

export async function generateDayPlan(preferences) {
  const json = await apiRequest('/api/plans/generate', {
    method: 'POST',
    body: preferences,
  });
  return json?.data || null;
}

export async function getSavedPlans(token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to view your saved day plans.');
    authErr.status = 401;
    throw authErr;
  }
  const json = await apiRequest('/api/plans', {
    method: 'GET',
    token,
  });
  return Array.isArray(json?.data) ? json.data : [];
}

export async function saveDayPlan(planPayload, token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to save your day plan.');
    authErr.status = 401;
    throw authErr;
  }
  const json = await apiRequest('/api/plans', {
    method: 'POST',
    token,
    body: planPayload,
  });
  return json?.data || null;
}

export async function deleteSavedPlan(planId, token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to remove a saved plan.');
    authErr.status = 401;
    throw authErr;
  }
  const json = await apiRequest(`/api/plans/${encodeURIComponent(String(planId))}`, {
    method: 'DELETE',
    token,
  });
  return json;
}

export default {
  generateDayPlan,
  getSavedPlans,
  saveDayPlan,
  deleteSavedPlan,
};
