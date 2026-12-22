import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  StatusBar,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { getSavedPlans, deleteSavedPlan } from '../services/planApi';
import { isSessionInvalidationError } from '../services/authStorage';
import { COLORS, SERIF_FONT, formatLkr } from '../theme/tokens';

export default function SavedPlansScreen({
  navigation,
  onBack,
  onSelectPlan,
  onCreatePlan,
  onRequireLogin,
}) {
  const auth = useAuth();
  const token = auth?.token;
  const isAuthenticated = auth?.isAuthenticated;

  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  const loadPlans = useCallback(
    async (isRefresh = false) => {
      if (!token) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const list = await getSavedPlans(token);
        setPlans(list);
      } catch (err) {
        if (isSessionInvalidationError(err)) {
          await auth?.handleUnauthorized?.('Your session expired. Please sign in again.');
          onRequireLogin?.();
          return;
        }
        setError(err?.message || 'Unable to load your saved plans.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, auth, onRequireLogin]
  );

  useEffect(() => {
    loadPlans(false);
  }, [loadPlans]);

  const handleDelete = async (planId) => {
    if (!token || deletingId) return;
    setDeletingId(planId);
    try {
      await deleteSavedPlan(planId, token);
      setPlans((prev) => prev.filter((p) => p.id !== planId));
    } catch (err) {
      setError(err?.message || 'Failed to delete saved plan.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation?.goBack) navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadPlans(true)} tintColor={COLORS.primary} />
        }
      >
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} activeOpacity={0.7} onPress={handleBack}>
            <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
          </TouchableOpacity>
          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Saved plans</Text>
            <Text style={styles.headerSubtitle}>Your personalized Haputale itineraries</Text>
          </View>
        </View>

        {!isAuthenticated ? (
          <View style={styles.centerBox}>
            <Ionicons name="lock-closed-outline" size={38} color={COLORS.primary} />
            <Text style={styles.emptyTitle}>Sign in to view saved plans</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={onRequireLogin}>
              <Text style={styles.primaryBtnText}>Sign In</Text>
            </TouchableOpacity>
          </View>
        ) : loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.emptySub}>Loading saved itineraries...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => loadPlans(false)}>
              <Text style={styles.primaryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : plans.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="map-outline" size={40} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>No saved plans yet</Text>
            <Text style={styles.emptySub}>
              Use Plan My Day to generate a tailored Haputale itinerary and save it here.
            </Text>
            {onCreatePlan && (
              <TouchableOpacity style={styles.primaryBtn} onPress={onCreatePlan}>
                <Text style={styles.primaryBtnText}>Create a Day Plan</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          plans.map((plan) => {
            const interestsText = Array.isArray(plan.interests) ? plan.interests.join(' + ') : '';
            const stopsCount = Array.isArray(plan.stops) ? plan.stops.length : 0;
            return (
              <TouchableOpacity
                key={String(plan.id)}
                style={styles.planCard}
                activeOpacity={0.85}
                onPress={() => onSelectPlan?.(plan)}
              >
                <View style={styles.cardTopRow}>
                  <View style={styles.savedBadge}>
                    <Text style={styles.savedBadgeText}>{plan.duration || 'Full Day'}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleDelete(plan.id)}
                    disabled={deletingId === plan.id}
                    style={styles.deleteIconBtn}
                  >
                    {deletingId === plan.id ? (
                      <ActivityIndicator size="small" color={COLORS.danger} />
                    ) : (
                      <Ionicons name="trash-outline" size={16} color={COLORS.textMuted} />
                    )}
                  </TouchableOpacity>
                </View>

                <Text style={styles.planTitle}>{plan.title || 'Haputale Itinerary'}</Text>
                <Text style={styles.planDetails}>
                  {interestsText} · {plan.travel_mode || 'Tuk-Tuk'} · {stopsCount}{' '}
                  {stopsCount === 1 ? 'stop' : 'stops'}
                </Text>
                <Text style={styles.planBudget}>
                  Est. {formatLkr(plan.estimated_total_lkr)} (Budget: {formatLkr(plan.budget_lkr)})
                </Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 22,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 14,
  },
  headerTextContainer: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontFamily: SERIF_FONT,
  },
  headerSubtitle: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  centerBox: {
    paddingVertical: 50,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 19,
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
    marginBottom: 12,
  },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13.5,
  },
  planCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  savedBadge: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  savedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  deleteIconBtn: {
    padding: 4,
  },
  planTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontFamily: SERIF_FONT,
    marginBottom: 4,
  },
  planDetails: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  planBudget: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 8,
  },
});
