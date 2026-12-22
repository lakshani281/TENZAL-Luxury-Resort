import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  StatusBar,
  Platform,
  Modal,
  ActivityIndicator,
  Linking,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { generateDayPlan, saveDayPlan } from '../services/planApi';
import { resolveDestinationImage } from '../services/destinationApi';
import { isSessionInvalidationError } from '../services/authStorage';
import { COLORS, SERIF_FONT, formatLkr } from '../theme/tokens';

export default function PlanMyDaySummaryScreen({
  navigation,
  isLoggedIn: isLoggedInProp = false,
  preferences,
  savedPlan = null,
  onPlanGenerated,
  onBack,
  onEdit,
  onLogin,
  onCreateAccount,
  onSavePlanDirect,
  onViewSavedPlansDirect,
}) {
  const auth = useAuth();
  const isLoggedIn = auth ? auth.isAuthenticated : isLoggedInProp;
  const token = auth?.token;

  const [plan, setPlan] = useState(savedPlan || null);
  const [loading, setLoading] = useState(!savedPlan);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isLoginModalVisible, setIsLoginModalVisible] = useState(false);

  const loadGeneratedPlan = useCallback(async () => {
    setLoading(true);
    setError('');
    setSaveError('');
    try {
      const generated = await generateDayPlan({
        duration: preferences?.duration || 'Full Day',
        custom_hours: preferences?.custom_hours || null,
        budget_lkr: preferences?.budget_lkr || 25000,
        interests: preferences?.interests || ['Nature', 'Food'],
        travel_mode: preferences?.travel_mode || 'Tuk-Tuk',
        travellers: preferences?.travellers || 2,
      });
      setPlan(generated);
      onPlanGenerated?.(generated);
    } catch (err) {
      setError(err?.message || 'Unable to generate your personalized itinerary. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [preferences, onPlanGenerated]);

  useEffect(() => {
    if (savedPlan) {
      setPlan(savedPlan);
      setLoading(false);
    } else {
      loadGeneratedPlan();
    }
  }, [savedPlan, loadGeneratedPlan]);

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation?.goBack) navigation.goBack();
  };

  const handleOpenRoutePreview = async () => {
    const stops = Array.isArray(plan?.stops) ? plan.stops : [];
    const coordStops = stops.filter(
      (s) => s.latitude !== null && s.latitude !== undefined && s.longitude !== null && s.longitude !== undefined
    );
    if (coordStops.length === 0) {
      Alert.alert('Route Preview', 'No map coordinates available for these stops.');
      return;
    }

    const origin = '6.7680,80.9580'; // TENZAL Resort Haputale
    const last = coordStops[coordStops.length - 1];
    const destination = `${last.latitude},${last.longitude}`;
    const waypoints = coordStops
      .slice(0, -1)
      .map((s) => `${s.latitude},${s.longitude}`)
      .join('|');
    const url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${
      waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''
    }`;

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Maps Unavailable', 'Could not open Google Maps on this device.');
    }
  };

  const handleSavePlanPress = async () => {
    if (!plan) return;
    if (!isLoggedIn || !token) {
      setIsLoginModalVisible(true);
      return;
    }

    setIsSaving(true);
    setSaveError('');
    try {
      const saved = await saveDayPlan(
        {
          title: plan.title,
          duration: plan.duration,
          budget_lkr: plan.budget_lkr,
          interests: plan.interests,
          travel_mode: plan.travel_mode,
          travellers: plan.travellers,
          estimated_total_lkr: plan.estimated_total_lkr,
          stops: plan.stops,
        },
        token
      );
      onSavePlanDirect?.(saved);
    } catch (err) {
      if (isSessionInvalidationError(err)) {
        await auth?.handleUnauthorized?.('Your session expired. Please sign in to save your plan.');
        setIsLoginModalVisible(true);
        return;
      }
      setSaveError(err?.message || 'Unable to save this plan right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleViewSavedPlansPress = () => {
    if (isLoggedIn && onViewSavedPlansDirect) {
      onViewSavedPlansDirect();
    } else {
      setIsLoginModalVisible(true);
    }
  };

  const stops = Array.isArray(plan?.stops) ? plan.stops : [];
  const travellersCount = Number(plan?.travellers || preferences?.travellers || 2);
  const interestsList = Array.isArray(plan?.interests)
    ? plan.interests
    : preferences?.interests || ['Nature'];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} activeOpacity={0.7} onPress={handleBack}>
            <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
          </TouchableOpacity>
          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Your curated day</Text>
            <Text style={styles.headerSubtitle}>
              {plan?.duration || preferences?.duration || 'Full Day'} · {interestsList.join(' + ')}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Building your personalized Haputale itinerary...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle-outline" size={28} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={loadGeneratedPlan}>
              <Text style={styles.retryBtnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : plan ? (
          <>
            <View style={styles.heroCard}>
              <View style={styles.heroHeader}>
                <Text style={styles.heroTag}>{savedPlan ? 'SAVED ITINERARY' : 'YOUR PERSONALISED PLAN'}</Text>
                <View style={styles.stopCountPill}>
                  <Text style={styles.stopCountText}>
                    {stops.length} {stops.length === 1 ? 'stop' : 'stops'}
                  </Text>
                </View>
              </View>
              <Text style={styles.heroTitle}>{plan.title || 'Haputale Highland Discovery'}</Text>
              <Text style={styles.heroDetails}>
                {plan.travel_mode} · {travellersCount} {travellersCount === 1 ? 'person' : 'people'} · Est.{' '}
                {formatLkr(plan.estimated_total_lkr)}
              </Text>
            </View>

            {/* Real Timeline Itinerary */}
            <View style={styles.timelineContainer}>
              {stops.map((stop, idx) => {
                const isLast = idx === stops.length - 1;
                const imgSource =
                  stop.image_url && /^https?:\/\//i.test(stop.image_url)
                    ? { uri: stop.image_url }
                    : resolveDestinationImage({ name: stop.name, image_url: stop.image_url });

                return (
                  <View key={`${stop.name}-${idx}`} style={styles.timelineRow}>
                    <View style={styles.timeColumn}>
                      <Text style={styles.timeText}>{stop.time}</Text>
                      <View style={styles.badgeNumberCircle}>
                        <Text style={styles.badgeNumberText}>{idx + 1}</Text>
                      </View>
                      {!isLast && <View style={styles.dashedLine} />}
                    </View>

                    <View style={styles.stopCard}>
                      <Image source={imgSource} style={styles.stopImage} resizeMode="cover" />
                      <View style={styles.stopInfo}>
                        <Text style={styles.stopCategory}>
                          {stop.category}
                          {stop.travel_minutes ? ` · ~${stop.travel_minutes} min travel` : ''}
                        </Text>
                        <Text style={styles.stopTitle}>{stop.name}</Text>
                        {stop.description ? (
                          <Text style={styles.stopDesc} numberOfLines={2}>
                            {stop.description}
                          </Text>
                        ) : null}
                        <View style={styles.costRow}>
                          <Ionicons name="wallet-outline" size={13} color={COLORS.primary} />
                          <Text style={styles.costText}>
                            Est. {formatLkr(stop.estimated_cost_lkr)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Interactive Route Preview */}
            <View style={styles.routeCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.routeHeading}>Highland Route Map</Text>
                <Text style={styles.routeSub}>Open multi-stop directions from TENZAL Resort</Text>
              </View>
              <TouchableOpacity
                style={styles.routeButton}
                activeOpacity={0.8}
                onPress={handleOpenRoutePreview}
              >
                <Ionicons name="map-outline" size={16} color={COLORS.primaryDark} />
                <Text style={styles.routeButtonText}>Preview Route</Text>
              </TouchableOpacity>
            </View>

            {/* Budget & Plan Basis Summary */}
            <View style={styles.infoCard}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Your budget target</Text>
                <Text style={styles.infoValue}>{formatLkr(plan.budget_lkr)}</Text>
              </View>
              <View style={[styles.infoRow, { marginTop: 8 }]}>
                <Text style={styles.infoLabel}>Estimated plan total</Text>
                <Text style={[styles.infoValue, { color: COLORS.primary }]}>
                  {formatLkr(plan.estimated_total_lkr)}
                </Text>
              </View>
              <View style={[styles.infoRow, { marginTop: 8 }]}>
                <Text style={styles.infoLabel}>Travel & group</Text>
                <Text style={styles.infoValue}>
                  {plan.travel_mode} · {travellersCount} {travellersCount === 1 ? 'person' : 'people'}
                </Text>
              </View>
            </View>

            {saveError ? (
              <View style={styles.saveErrorBox}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
                <Text style={styles.saveErrorText}>{saveError}</Text>
              </View>
            ) : null}

            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.secondaryButton} activeOpacity={0.75} onPress={onEdit}>
                <Text style={styles.secondaryButtonText}>Edit Preferences</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryButton}
                activeOpacity={0.75}
                onPress={loadGeneratedPlan}
              >
                <Text style={styles.secondaryButtonText}>Regenerate Plan</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.primaryButton, isSaving && { opacity: 0.7 }]}
                activeOpacity={0.85}
                disabled={isSaving}
                onPress={handleSavePlanPress}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>{savedPlan ? 'Save a Copy' : 'Save Plan'}</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.textLinkButton}
                activeOpacity={0.7}
                onPress={handleViewSavedPlansPress}
              >
                <Text style={styles.textLinkText}>View Saved Plans</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Sign In Bottom Sheet Prompt */}
      <Modal
        visible={isLoginModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsLoginModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalBackdropTap}
            activeOpacity={1}
            onPress={() => setIsLoginModalVisible(false)}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalDragHandle} />
            <View style={styles.lockIconContainer}>
              <Ionicons name="lock-closed-outline" size={24} color={COLORS.primary} />
            </View>
            <Text style={styles.modalTitle}>Sign in to Save Your Plan</Text>
            <Text style={styles.modalSubtitle}>
              Save your personalized Haputale itinerary to access it anytime from your profile.
            </Text>

            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              activeOpacity={0.85}
              onPress={() => {
                setIsLoginModalVisible(false);
                onLogin?.();
              }}
            >
              <Text style={styles.modalPrimaryBtnText}>Sign In</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              activeOpacity={0.7}
              onPress={() => {
                setIsLoginModalVisible(false);
                onCreateAccount?.();
              }}
            >
              <Text style={styles.modalSecondaryBtnText}>Create Account</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalNotNowBtn}
              activeOpacity={0.7}
              onPress={() => setIsLoginModalVisible(false)}
            >
              <Text style={styles.modalNotNowText}>Not Now</Text>
            </TouchableOpacity>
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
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
    marginRight: 15,
  },
  headerTextContainer: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 23,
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
    paddingVertical: 56,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 14,
    fontSize: 13.5,
    color: COLORS.textSecondary,
  },
  errorBox: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 16,
    padding: 20,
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
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  heroCard: {
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    padding: 22,
    marginBottom: 22,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroTag: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  stopCountPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  stopCountText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '700',
  },
  heroTitle: {
    color: COLORS.white,
    fontSize: 24,
    fontWeight: '700',
    fontFamily: SERIF_FONT,
    marginTop: 10,
  },
  heroDetails: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 13,
    marginTop: 6,
  },
  timelineContainer: {
    marginBottom: 18,
  },
  timelineRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  timeColumn: {
    width: 68,
    alignItems: 'center',
    paddingTop: 4,
    position: 'relative',
  },
  timeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 8,
  },
  badgeNumberCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F3DFD2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#8A4E38',
  },
  dashedLine: {
    position: 'absolute',
    top: 52,
    bottom: -20,
    width: 1,
    borderWidth: 1,
    borderColor: '#CBD5E0',
    borderStyle: 'dashed',
  },
  stopCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopImage: {
    width: 74,
    height: 74,
    borderRadius: 12,
    marginRight: 12,
    backgroundColor: COLORS.surfaceAlt,
  },
  stopInfo: {
    flex: 1,
  },
  stopCategory: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    fontWeight: '600',
    marginBottom: 3,
  },
  stopTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontFamily: SERIF_FONT,
    marginBottom: 4,
  },
  stopDesc: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    lineHeight: 16,
    marginBottom: 6,
  },
  costRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  costText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  routeCard: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  routeHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  routeSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  routeButton: {
    backgroundColor: COLORS.surface,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routeButtonText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  infoCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 18,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  saveErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  saveErrorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 12.5,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  secondaryButton: {
    flex: 0.48,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  primaryButton: {
    flex: 0.48,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.white,
  },
  textLinkButton: {
    flex: 0.48,
    paddingVertical: 14,
    alignItems: 'center',
  },
  textLinkText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  modalBackdropTap: {
    flex: 1,
  },
  modalContent: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 34,
    alignItems: 'center',
  },
  modalDragHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#CBD5E0',
    borderRadius: 2,
    marginBottom: 20,
  },
  lockIconContainer: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontFamily: SERIF_FONT,
    marginBottom: 6,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 22,
  },
  modalPrimaryBtn: {
    width: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 12,
  },
  modalPrimaryBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '700',
  },
  modalSecondaryBtn: {
    width: '100%',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 14,
  },
  modalSecondaryBtnText: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  modalNotNowBtn: {
    paddingVertical: 6,
  },
  modalNotNowText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
});
