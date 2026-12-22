import React, { useState, useEffect, useCallback } from 'react';
import Header from '../components/layout/Header';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import { useToast } from '../components/common/Toast';
import api from '../api/client';
import { formatLkr, formatShortDate } from '../utils/currency';
import {
  Plus,
  RefreshCw,
  AlertCircle,
  Eye,
  Edit2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'checked_in', label: 'Checked In' },
  { id: 'checked_out', label: 'Checked Out' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

const EMPTY_BOOKING = {
  room_id: '',
  guest_name: '',
  guest_email: '',
  guest_phone: '',
  guest_count: 1,
  check_in: '',
  check_out: '',
  notes: '',
};

const PAGE_LIMIT = 15;

export default function BookingsPage() {
  const toast = useToast();
  const [bookings, setBookings] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [rooms, setRooms] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [formData, setFormData] = useState(EMPTY_BOOKING);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Details & Edit modals
  const [detailBooking, setDetailBooking] = useState(null);
  const [editingBooking, setEditingBooking] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_BOOKING);

  // Confirmation modal for status transitions
  const [pendingAction, setPendingAction] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchBookings = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = { limit: PAGE_LIMIT, page };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (debouncedSearch) params.search = debouncedSearch;
      const res = await api.get('/bookings', { params });
      const rows = Array.isArray(res.data?.bookings)
        ? res.data.bookings
        : Array.isArray(res.data?.data)
        ? res.data.data
        : [];
      setBookings(rows);
      if (res.data?.pagination) {
        setPagination(res.data.pagination);
      } else {
        setPagination({
          page,
          limit: PAGE_LIMIT,
          total: rows.length,
          totalPages: 1,
        });
      }
    } catch (err) {
      setError(err.message || 'Failed to load bookings.');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, debouncedSearch, page]);

  const fetchRooms = useCallback(async () => {
    try {
      const res = await api.get('/rooms');
      setRooms(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      // Room options optional if list fails
    }
  }, []);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  const activeRooms = rooms.filter((r) => r.status === 'active');

  const requestStatusChange = (booking, nextStatus) => {
    setCancelReason('');
    setPendingAction({ booking, nextStatus });
  };

  const confirmStatusChange = async () => {
    if (!pendingAction) return;
    const { booking, nextStatus } = pendingAction;
    setIsUpdatingStatus(true);
    try {
      const payload = { status: nextStatus };
      if (nextStatus === 'cancelled' && cancelReason.trim()) {
        payload.reason = cancelReason.trim();
      }
      await api.patch(`/bookings/${booking.id}/status`, payload);
      toast.success(`Booking ${booking.reference} marked as ${nextStatus.replace(/_/g, ' ')}.`);
      setPendingAction(null);
      setDetailBooking(null);
      fetchBookings();
    } catch (err) {
      toast.error(err.message || 'Failed to update booking status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (formData.check_in && formData.check_out && formData.check_out <= formData.check_in) {
      toast.warning('Check-out date must be after check-in date.');
      return;
    }
    setIsSubmitting(true);
    try {
      await api.post('/bookings', {
        room_id: Number(formData.room_id),
        guest_name: formData.guest_name.trim(),
        guest_email: formData.guest_email.trim() || undefined,
        guest_phone: formData.guest_phone.trim() || undefined,
        guest_count: Number(formData.guest_count) || 1,
        check_in: formData.check_in,
        check_out: formData.check_out,
        notes: formData.notes.trim() || undefined,
      });
      toast.success('Booking created successfully.');
      setCreateOpen(false);
      setFormData(EMPTY_BOOKING);
      setPage(1);
      fetchBookings();
    } catch (err) {
      toast.error(err.message || 'Failed to create booking.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = (b) => {
    setEditingBooking(b);
    setEditForm({
      room_id: String(b.room_id || ''),
      guest_name: b.guest_name || '',
      guest_email: b.guest_email || '',
      guest_phone: b.guest_phone || '',
      guest_count: b.guest_count || 1,
      check_in: b.check_in ? String(b.check_in).slice(0, 10) : '',
      check_out: b.check_out ? String(b.check_out).slice(0, 10) : '',
      notes: b.notes || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingBooking) return;
    setIsSubmitting(true);
    try {
      const isFinalized = ['completed', 'cancelled', 'checked_out'].includes(editingBooking.status);
      const payload = isFinalized
        ? { notes: editForm.notes.trim() || null }
        : {
            room_id: Number(editForm.room_id),
            guest_name: editForm.guest_name.trim(),
            guest_email: editForm.guest_email.trim() || null,
            guest_phone: editForm.guest_phone.trim() || null,
            guest_count: Number(editForm.guest_count) || 1,
            check_in: editForm.check_in,
            check_out: editForm.check_out,
            notes: editForm.notes.trim() || null,
          };

      await api.put(`/bookings/${editingBooking.id}`, payload);
      toast.success(`Booking ${editingBooking.reference} updated.`);
      setEditingBooking(null);
      fetchBookings();
    } catch (err) {
      toast.error(err.message || 'Failed to update booking.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Header
        title="Bookings"
        subtitle="Manage guest reservations, check-ins, check-outs, and historical stay records"
        searchPlaceholder="Search by reference, guest, or room..."
        onSearchChange={setSearchQuery}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id);
                setPage(1);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#245d6a] text-white shadow-xs'
                  : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchBookings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#245d6a] hover:bg-[#18424b] text-white text-xs font-semibold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Booking
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Bookings Table */}
      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading bookings...</div>
        ) : bookings.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">No bookings found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50/80 text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Reference</th>
                  <th className="px-5 py-3.5 font-semibold">Guest</th>
                  <th className="px-5 py-3.5 font-semibold">Room</th>
                  <th className="px-5 py-3.5 font-semibold">Stay Dates</th>
                  <th className="px-5 py-3.5 font-semibold">Total</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {bookings.map((b) => (
                  <tr key={b.id} className="hover:bg-gray-50/50">
                    <td className="px-5 py-4 font-mono text-xs font-semibold text-gray-900 whitespace-nowrap">
                      {b.reference}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">{b.guest_name}</p>
                      {b.guest_email && (
                        <p className="text-xs text-gray-500">{b.guest_email}</p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-gray-700 whitespace-nowrap">
                      {b.room_number ? `Room ${b.room_number}` : `Room #${b.room_id}`}
                    </td>
                    <td className="px-5 py-4 text-xs text-gray-600 whitespace-nowrap">
                      {formatShortDate(b.check_in)} → {formatShortDate(b.check_out)}
                    </td>
                    <td className="px-5 py-4 font-semibold text-gray-900 whitespace-nowrap">
                      {formatLkr(b.total_amount)}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailBooking(b)}
                          title="View booking details"
                          className="p-1.5 rounded-lg text-gray-500 hover:text-[#245d6a] hover:bg-teal-50 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          title="Edit booking"
                          className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        {b.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => requestStatusChange(b, 'confirmed')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                        )}
                        {b.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => requestStatusChange(b, 'checked_in')}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-50 text-teal-800 hover:bg-teal-100 text-xs font-semibold cursor-pointer"
                          >
                            Check In
                          </button>
                        )}
                        {b.status === 'checked_in' && (
                          <button
                            type="button"
                            onClick={() => requestStatusChange(b, 'checked_out')}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                          >
                            Check Out
                          </button>
                        )}
                        {(b.status === 'checked_out' || b.status === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => requestStatusChange(b, 'completed')}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-semibold cursor-pointer"
                          >
                            Complete
                          </button>
                        )}
                        {(b.status === 'pending' || b.status === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => requestStatusChange(b, 'cancelled')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!isLoading && pagination.total > 0 && (
          <div className="px-6 py-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{Math.max(1, pagination.totalPages || 1)}</strong> ·{' '}
              <strong>{pagination.total}</strong> total reservation{pagination.total === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={page >= (pagination.totalPages || 1)}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Booking Details Modal */}
      <Modal
        isOpen={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={detailBooking ? `Booking ${detailBooking.reference}` : 'Booking Details'}
        maxWidth="max-w-lg"
      >
        {detailBooking && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3.5 bg-[#f8f8f6] rounded-2xl border border-gray-200/80">
              <div>
                <p className="font-serif text-lg font-bold text-gray-900">{detailBooking.guest_name}</p>
                <p className="text-gray-500">{detailBooking.guest_email || 'No email recorded'}</p>
              </div>
              <StatusBadge status={detailBooking.status} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-gray-100 bg-white">
                <span className="text-gray-400 block">Room</span>
                <span className="font-semibold text-gray-900">
                  {detailBooking.room_number ? `Room ${detailBooking.room_number}` : `Room #${detailBooking.room_id}`}
                  {detailBooking.room_name ? ` — ${detailBooking.room_name}` : ''}
                </span>
              </div>
              <div className="p-3 rounded-xl border border-gray-100 bg-white">
                <span className="text-gray-400 block">Guests</span>
                <span className="font-semibold text-gray-900">{detailBooking.guest_count || 1} guest(s)</span>
              </div>
              <div className="p-3 rounded-xl border border-gray-100 bg-white">
                <span className="text-gray-400 block">Check-in</span>
                <span className="font-semibold text-gray-900">{formatShortDate(detailBooking.check_in)}</span>
              </div>
              <div className="p-3 rounded-xl border border-gray-100 bg-white">
                <span className="text-gray-400 block">Check-out</span>
                <span className="font-semibold text-gray-900">{formatShortDate(detailBooking.check_out)}</span>
              </div>
              <div className="p-3 rounded-xl border border-gray-100 bg-white">
                <span className="text-gray-400 block">Contact Phone</span>
                <span className="font-semibold text-gray-900">{detailBooking.guest_phone || 'Not provided'}</span>
              </div>
              <div className="p-3 rounded-xl border border-gray-100 bg-white">
                <span className="text-gray-400 block">Historical Total</span>
                <span className="font-bold text-[#245d6a] text-sm">{formatLkr(detailBooking.total_amount)}</span>
              </div>
            </div>

            {detailBooking.notes && (
              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/70 text-amber-900">
                <span className="block font-semibold uppercase tracking-wider text-[10px] text-amber-800 mb-1">
                  Guest / Staff Notes
                </span>
                <p>{detailBooking.notes}</p>
              </div>
            )}

            {detailBooking.cancellation_reason && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900">
                <span className="block font-semibold uppercase tracking-wider text-[10px] text-rose-700 mb-1">
                  Cancellation Reason
                </span>
                <p>{detailBooking.cancellation_reason}</p>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setDetailBooking(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Booking Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Room Booking"
      >
        <form onSubmit={handleCreateBooking} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Active Room *</label>
            <select
              required
              value={formData.room_id}
              onChange={(e) => setFormData((p) => ({ ...p, room_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
            >
              <option value="">Select an active room...</option>
              {activeRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Room {r.room_number} — {r.name} ({formatLkr(r.price_per_night)}/night · max {r.capacity})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Guest Name *</label>
              <input
                type="text"
                required
                value={formData.guest_name}
                onChange={(e) => setFormData((p) => ({ ...p, guest_name: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Guest Email</label>
              <input
                type="email"
                value={formData.guest_email}
                onChange={(e) => setFormData((p) => ({ ...p, guest_email: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Guest Phone</label>
              <input
                type="tel"
                value={formData.guest_phone}
                onChange={(e) => setFormData((p) => ({ ...p, guest_phone: e.target.value }))}
                placeholder="+94 77 123 4567"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Guests *</label>
              <input
                type="number"
                min="1"
                max="20"
                required
                value={formData.guest_count}
                onChange={(e) => setFormData((p) => ({ ...p, guest_count: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Check-in *</label>
              <input
                type="date"
                required
                value={formData.check_in}
                onChange={(e) => setFormData((p) => ({ ...p, check_in: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Check-out *</label>
              <input
                type="date"
                required
                value={formData.check_out}
                onChange={(e) => setFormData((p) => ({ ...p, check_out: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Special Notes</label>
            <textarea
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Arrival time, dietary preferences, or requests..."
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-[#245d6a] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? 'Creating...' : 'Create Booking'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Booking Modal */}
      <Modal
        isOpen={Boolean(editingBooking)}
        onClose={() => setEditingBooking(null)}
        title={editingBooking ? `Edit Booking ${editingBooking.reference}` : 'Edit Booking'}
      >
        {editingBooking && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            {['completed', 'cancelled', 'checked_out'].includes(editingBooking.status) ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800">
                This booking is <strong>{editingBooking.status.replace(/_/g, ' ')}</strong>. Dates, room, and
                historical billing totals are locked; only notes can be updated.
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Room</label>
                  <select
                    required
                    value={editForm.room_id}
                    onChange={(e) => setEditForm((p) => ({ ...p, room_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        Room {r.room_number} — {r.name} ({formatLkr(r.price_per_night)}/night)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Guest Name *</label>
                    <input
                      type="text"
                      required
                      value={editForm.guest_name}
                      onChange={(e) => setEditForm((p) => ({ ...p, guest_name: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Guest Phone</label>
                    <input
                      type="tel"
                      value={editForm.guest_phone}
                      onChange={(e) => setEditForm((p) => ({ ...p, guest_phone: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Check-in</label>
                    <input
                      type="date"
                      required
                      value={editForm.check_in}
                      onChange={(e) => setEditForm((p) => ({ ...p, check_in: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Check-out</label>
                    <input
                      type="date"
                      required
                      value={editForm.check_out}
                      onChange={(e) => setEditForm((p) => ({ ...p, check_out: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Guests</label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      required
                      value={editForm.guest_count}
                      onChange={(e) => setEditForm((p) => ({ ...p, guest_count: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Notes</label>
              <textarea
                rows={3}
                value={editForm.notes}
                onChange={(e) => setEditForm((p) => ({ ...p, notes: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl bg-[#245d6a] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Status Transition Confirmation Modal */}
      <Modal
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        title="Confirm Status Change"
        maxWidth="max-w-md"
      >
        {pendingAction && (
          <div className="space-y-4 text-sm text-gray-600">
            <p>
              Mark booking <strong>{pendingAction.booking.reference}</strong> ({pendingAction.booking.guest_name}) as{' '}
              <strong className="capitalize">{pendingAction.nextStatus.replace(/_/g, ' ')}</strong>?
            </p>
            {pendingAction.nextStatus === 'cancelled' && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Cancellation Reason (Optional)
                </label>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Guest requested cancellation"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmStatusChange}
                disabled={isUpdatingStatus}
                className={`px-5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                  pendingAction.nextStatus === 'cancelled'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#245d6a] hover:bg-[#18424b]'
                }`}
              >
                {isUpdatingStatus ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
