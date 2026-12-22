/**
 * TENZAL Luxury Resort — Room & Booking API Service Client
 * Integrates with backend /api/rooms and /api/bookings endpoints.
 */

import { apiRequest } from './apiConfig';

export async function getRooms({ search, status } = {}) {
  const params = [];
  if (search && search.trim()) {
    params.push(`search=${encodeURIComponent(search.trim())}`);
  }
  if (status && status !== 'all') {
    params.push(`status=${encodeURIComponent(status)}`);
  }
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  const json = await apiRequest(`/api/rooms${qs}`, { method: 'GET' });
  return Array.isArray(json?.data) ? json.data : [];
}

export async function getRoomById(roomId) {
  if (!roomId) throw new Error('Room ID is required.');
  const json = await apiRequest(`/api/rooms/${encodeURIComponent(String(roomId))}`, { method: 'GET' });
  if (!json?.data) throw new Error('Room not found.');
  return json.data;
}

export async function checkRoomAvailability(roomId, checkIn, checkOut) {
  if (!roomId) throw new Error('Room ID is required.');
  if (!checkIn || !checkOut) throw new Error('Check-in and check-out dates are required.');

  const path = `/api/rooms/${encodeURIComponent(String(roomId))}/availability?checkIn=${encodeURIComponent(
    checkIn
  )}&checkOut=${encodeURIComponent(checkOut)}`;
  const json = await apiRequest(path, { method: 'GET' });
  return json?.data || null;
}

export async function createBooking(bookingData, token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Authentication required. Please sign in to book a room.');
    authErr.status = 401;
    throw authErr;
  }

  const payload = {
    room_id: Number(bookingData.room_id),
    guest_name: String(bookingData.guest_name || '').trim(),
    guest_count: Number(bookingData.guest_count || 1),
    check_in: bookingData.check_in,
    check_out: bookingData.check_out,
  };

  if (bookingData.guest_phone && String(bookingData.guest_phone).trim()) {
    payload.guest_phone = String(bookingData.guest_phone).trim();
  }
  if (bookingData.notes && String(bookingData.notes).trim()) {
    payload.notes = String(bookingData.notes).trim();
  }

  const json = await apiRequest('/api/bookings', {
    method: 'POST',
    token,
    body: payload,
  });

  if (!json?.data) {
    throw new Error('Booking succeeded but server did not return booking details.');
  }
  return json.data;
}

export async function getBookingById(bookingId, token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Authentication required to view booking details.');
    authErr.status = 401;
    throw authErr;
  }
  if (!bookingId) throw new Error('Booking ID is required.');

  const json = await apiRequest(`/api/bookings/${encodeURIComponent(String(bookingId))}`, {
    method: 'GET',
    token,
  });

  if (!json?.data) throw new Error('Booking not found.');
  return json.data;
}

/**
 * GET /api/bookings/my-bookings
 * Retrieve authenticated guest's own reservation history.
 */
export async function getMyBookings(token, { page = 1, limit = 20, status } = {}) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to view your bookings.');
    authErr.status = 401;
    throw authErr;
  }

  const params = [`page=${Math.max(1, Number(page) || 1)}`, `limit=${Math.min(50, Math.max(1, Number(limit) || 20))}`];
  if (status && status !== 'all') {
    params.push(`status=${encodeURIComponent(status)}`);
  }

  const json = await apiRequest(`/api/bookings/my-bookings?${params.join('&')}`, {
    method: 'GET',
    token,
  });

  return {
    bookings: Array.isArray(json?.bookings) ? json.bookings : Array.isArray(json?.data) ? json.data : [],
    pagination: json?.pagination || null,
  };
}

/**
 * PATCH /api/bookings/:id/cancel
 * Guest self-cancellation subject to resort cancellation policy.
 */
export async function cancelBooking(bookingId, reason, token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    const authErr = new Error('Please sign in to cancel your booking.');
    authErr.status = 401;
    throw authErr;
  }
  if (!bookingId) throw new Error('Booking ID is required.');

  const body = reason && String(reason).trim() ? { reason: String(reason).trim() } : {};
  const json = await apiRequest(`/api/bookings/${encodeURIComponent(String(bookingId))}/cancel`, {
    method: 'PATCH',
    token,
    body,
  });

  return json?.data || null;
}

export default {
  getRooms,
  getRoomById,
  checkRoomAvailability,
  createBooking,
  getBookingById,
  getMyBookings,
  cancelBooking,
};
