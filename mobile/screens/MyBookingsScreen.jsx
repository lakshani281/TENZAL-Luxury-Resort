import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  StyleSheet,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getMyBookings, cancelBooking } from '../services/bookingApi';
import { isSessionInvalidationError } from '../services/authStorage';
import { COLORS, SERIF_FONT, formatLkr, formatShortDate } from '../theme/tokens';

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'current', label: 'Current Stay' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGE_MAP = {
  pending: { label: 'Pending', bg: '#FEF3C7', color: '#B45309' },
  confirmed: { label: 'Confirmed', bg: '#DCFCE7', color: '#15803D' },
  checked_in: { label: 'Checked In', bg: '#CCFBF1', color: '#0F766E' },
  checked_out: { label: 'Checked Out', bg: '#E0E7FF', color: '#3730A3' },
  completed: { label: 'Completed', bg: '#F1F5F9', color: '#475569' },
  cancelled: { label: 'Cancelled', bg: '#FEE2E2', color: '#991B1B' },
};

export default function MyBookingsScreen({
  onBack,
  onBrowseRooms,
  onRequireLogin,
}) {
  const auth = useAuth();
  const token = auth?.token;
  const isAuthenticated = auth?.isAuthenticated;

  const [bookings, setBookings] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Details & Cancel modals
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  const loadBookings = useCallback(
    async (isRefresh = false) => {
      if (!token) {
        setLoading(false);
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const res = await getMyBookings(token, { page: 1, limit: 50 });
        setBookings(res.bookings || []);
      } catch (err) {
        if (isSessionInvalidationError(err)) {
          await auth?.handleUnauthorized?.('Your session expired. Please sign in to view your bookings.');
          onRequireLogin?.();
          return;
        }
        setError(err?.message || 'Unable to load your bookings right now.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, auth, onRequireLogin]
  );

  useEffect(() => {
    loadBookings(false);
  }, [loadBookings]);

  const filteredBookings = bookings.filter((b) => {
    const s = String(b.status || '').toLowerCase();
    if (activeTab === 'upcoming') return s === 'pending' || s === 'confirmed';
    if (activeTab === 'current') return s === 'checked_in';
    if (activeTab === 'completed') return s === 'completed' || s === 'checked_out';
    if (activeTab === 'cancelled') return s === 'cancelled';
    return true;
  });

  const handleConfirmCancel = async () => {
    if (!cancelTarget || isCancelling) return;
    setIsCancelling(true);
    setCancelError('');
    try {
      const updated = await cancelBooking(cancelTarget.id, cancelReason, token);
      setBookings((prev) =>
        prev.map((b) => (b.id === cancelTarget.id ? { ...b, ...(updated || {}), status: 'cancelled' } : b))
      );
      setSuccessNotice(`Booking ${cancelTarget.reference} has been cancelled.`);
      setCancelTarget(null);
      setSelectedBooking(null);
      setCancelReason('');
    } catch (err) {
      if (isSessionInvalidationError(err)) {
        await auth?.handleUnauthorized?.('Your session expired. Please sign in again.');
        onRequireLogin?.();
        return;
      }
      setCancelError(err?.message || 'Unable to cancel this booking.');
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />

      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.75}>
          <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.brand}>MY STAYS</Text>
          <Text style={styles.heading}>My Bookings</Text>
        </View>
      </View>

      {!isAuthenticated ? (
        <View style={styles.centerBox}>
          <Ionicons name="lock-closed-outline" size={40} color={COLORS.primary} />
          <Text style={styles.emptyTitle}>Sign in to view your stays</Text>
          <Text style={styles.emptySub}>
            Access your upcoming reservations, check-in details, and stay history.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onRequireLogin}>
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabBar}
            contentContainerStyle={styles.tabBarContent}
          >
            {FILTER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  onPress={() => setActiveTab(tab.id)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadBookings(true)}
                tintColor={COLORS.primary}
              />
            }
          >
            {successNotice ? (
              <View style={styles.successBanner}>
                <Ionicons name="checkmark-circle-outline" size={16} color={COLORS.success} />
                <Text style={styles.successText}>{successNotice}</Text>
              </View>
            ) : null}

            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.emptySub}>Loading your reservations...</Text>
              </View>
            ) : error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={24} color={COLORS.danger} />
                <Text style={styles.errorText}>{error}</Text>
                <TouchableOpacity style={styles.retryBtn} onPress={() => loadBookings(false)}>
                  <Text style={styles.retryBtnText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : filteredBookings.length === 0 ? (
              <View style={styles.centerBox}>
                <Ionicons name="bed-outline" size={38} color={COLORS.textMuted} />
                <Text style={styles.emptyTitle}>No reservations found</Text>
                <Text style={styles.emptySub}>
                  {activeTab === 'all'
                    ? 'You have not booked a stay at TENZAL yet. Browse our suites to plan your retreat.'
                    : `No ${activeTab} reservations at the moment.`}
                </Text>
                {activeTab === 'all' && onBrowseRooms ? (
                  <TouchableOpacity style={styles.primaryBtn} onPress={onBrowseRooms}>
                    <Text style={styles.primaryBtnText}>Browse Rooms & Suites</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              filteredBookings.map((b) => {
                const statusInfo =
                  STATUS_BADGE_MAP[String(b.status || '').toLowerCase()] || STATUS_BADGE_MAP.pending;
                const canCancel = ['pending', 'confirmed'].includes(String(b.status || '').toLowerCase());

                return (
                  <TouchableOpacity
                    key={String(b.id)}
                    style={styles.card}
                    activeOpacity={0.85}
                    onPress={() => setSelectedBooking(b)}
                  >
                    <View style={styles.cardTop}>
                      <Text style={styles.refText}>{b.reference || `#${b.id}`}</Text>
                      <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
                        <Text style={[styles.statusText, { color: statusInfo.color }]}>
                          {statusInfo.label}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.roomTitle}>
                      {b.room_name || `Room ${b.room_number || b.room_id}`}
                    </Text>
                    <Text style={styles.dateRow}>
                      {formatShortDate(b.check_in)} → {formatShortDate(b.check_out)} · {b.guest_count || 1}{' '}
                      {Number(b.guest_count) === 1 ? 'guest' : 'guests'}
                    </Text>

                    <View style={styles.cardFooter}>
                      <Text style={styles.totalAmount}>{formatLkr(b.total_amount)}</Text>
                      <View style={styles.footerActions}>
                        <TouchableOpacity
                          style={styles.detailChip}
                          onPress={() => setSelectedBooking(b)}
                        >
                          <Text style={styles.detailChipText}>Details</Text>
                        </TouchableOpacity>
                        {canCancel && (
                          <TouchableOpacity
                            style={styles.cancelChip}
                            onPress={() => {
                              setCancelError('');
                              setCancelReason('');
                              setCancelTarget(b);
                            }}
                          >
                            <Text style={styles.cancelChipText}>Cancel</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </>
      )}

      {/* Booking Details Modal */}
      <Modal
        visible={Boolean(selectedBooking)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedBooking(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            {selectedBooking && (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Reservation Details</Text>
                  <TouchableOpacity onPress={() => setSelectedBooking(null)}>
                    <Ionicons name="close" size={22} color={COLORS.primaryDark} />
                  </TouchableOpacity>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Reference</Text>
                  <Text style={styles.detailVal}>{selectedBooking.reference}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Room</Text>
                  <Text style={styles.detailVal}>
                    {selectedBooking.room_name || `Room ${selectedBooking.room_number || selectedBooking.room_id}`}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Status</Text>
                  <Text style={styles.detailVal}>
                    {(STATUS_BADGE_MAP[String(selectedBooking.status || '').toLowerCase()] || {}).label ||
                      selectedBooking.status}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Check-in</Text>
                  <Text style={styles.detailVal}>{formatShortDate(selectedBooking.check_in)}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Check-out</Text>
                  <Text style={styles.detailVal}>{formatShortDate(selectedBooking.check_out)}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Guests</Text>
                  <Text style={styles.detailVal}>{selectedBooking.guest_count || 1}</Text>
                </View>
                <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.detailLabel}>Total Amount</Text>
                  <Text style={[styles.detailVal, { color: COLORS.primary, fontSize: 16 }]}>
                    {formatLkr(selectedBooking.total_amount)}
                  </Text>
                </View>

                {selectedBooking.notes ? (
                  <View style={styles.noteBox}>
                    <Text style={styles.noteLabel}>Special Requests</Text>
                    <Text style={styles.noteBody}>{selectedBooking.notes}</Text>
                  </View>
                ) : null}

                {selectedBooking.cancellation_reason ? (
                  <View style={styles.cancelNoteBox}>
                    <Text style={styles.cancelNoteLabel}>Cancellation Note</Text>
                    <Text style={styles.cancelNoteBody}>{selectedBooking.cancellation_reason}</Text>
                  </View>
                ) : null}

                {['pending', 'confirmed'].includes(String(selectedBooking.status || '').toLowerCase()) && (
                  <TouchableOpacity
                    style={styles.cancelActionBtn}
                    onPress={() => {
                      const target = selectedBooking;
                      setSelectedBooking(null);
                      setCancelError('');
                      setCancelReason('');
                      setCancelTarget(target);
                    }}
                  >
                    <Text style={styles.cancelActionText}>Cancel This Reservation</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Cancel Confirmation Modal */}
      <Modal
        visible={Boolean(cancelTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => !isCancelling && setCancelTarget(null)}
      >
        <View style={styles.centerModalOverlay}>
          <View style={styles.centerModalCard}>
            <Text style={styles.modalTitle}>Cancel Booking?</Text>
            <Text style={styles.cancelSubtitle}>
              Cancel reservation {cancelTarget?.reference} for {cancelTarget?.room_name || 'your suite'}?
              Cancellations are permitted up to 24 hours prior to check-in.
            </Text>

            <TextInput
              style={styles.reasonInput}
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Optional reason for cancellation..."
              placeholderTextColor={COLORS.textMuted}
              maxLength={300}
              editable={!isCancelling}
            />

            {cancelError ? <Text style={styles.cancelErrText}>{cancelError}</Text> : null}

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.keepBtn}
                disabled={isCancelling}
                onPress={() => setCancelTarget(null)}
              >
                <Text style={styles.keepBtnText}>Keep Booking</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmCancelBtn, isCancelling && { opacity: 0.65 }]}
                disabled={isCancelling}
                onPress={handleConfirmCancel}
              >
                {isCancelling ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <Text style={styles.confirmCancelText}>Cancel Stay</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.8,
    color: COLORS.primary,
  },
  heading: {
    fontFamily: SERIF_FONT,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.text,
  },
  tabBar: {
    maxHeight: 46,
    marginBottom: 8,
  },
  tabBarContent: {
    paddingHorizontal: 20,
    gap: 8,
    alignItems: 'center',
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.white,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 36,
  },
  centerBox: {
    flex: 1,
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  successText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.success,
    fontWeight: '600',
  },
  errorBox: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    textAlign: 'center',
    marginVertical: 10,
  },
  retryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  refText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.8,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  roomTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
  },
  dateRow: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primary,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  detailChip: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  detailChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cancelChip: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  cancelChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.text,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  detailLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  noteBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  noteLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  noteBody: {
    fontSize: 13,
    color: COLORS.text,
  },
  cancelNoteBox: {
    backgroundColor: '#FFF5F5',
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  cancelNoteLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.danger,
    marginBottom: 4,
  },
  cancelNoteBody: {
    fontSize: 13,
    color: COLORS.danger,
  },
  cancelActionBtn: {
    marginTop: 18,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cancelActionText: {
    color: COLORS.danger,
    fontWeight: '700',
    fontSize: 14,
  },
  centerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  centerModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 22,
  },
  cancelSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 8,
    lineHeight: 19,
  },
  reasonInput: {
    marginTop: 14,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
  cancelErrText: {
    marginTop: 10,
    color: COLORS.danger,
    fontSize: 12.5,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  keepBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  keepBtnText: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 13,
  },
  confirmCancelBtn: {
    flex: 1,
    backgroundColor: COLORS.danger,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmCancelText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
});
