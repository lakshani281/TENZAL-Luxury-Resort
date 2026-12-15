import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  ActivityIndicator,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation from '../components/BottomNavigation';
import { useAuth } from '../context/AuthContext';
import { isSessionInvalidationError } from '../services/authStorage';

const PHONE_REGEX = /^[\d\s+\-().]{6,25}$/;

export default function ProfileScreen({
  isLoggedIn: isLoggedInProp,
  authUser: authUserProp,
  onTabPress,
  onSignIn,
  onCreateAccount,
  onSignOut,
  onOpenSavedPlans,
  onOpenFoodMenu,
}) {
  const auth = useAuth();
  const isLoggedIn = auth ? auth.isAuthenticated : Boolean(isLoggedInProp);
  const authUser = auth ? auth.user : authUserProp;

  const [isEditing, setIsEditing] = useState(false);
  const isEditingRef = useRef(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('Sri Lanka');
  const [address, setAddress] = useState('');

  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    isEditingRef.current = isEditing;
  }, [isEditing]);

  // Sync form fields from shared AuthContext user without clobbering active in-progress edits
  useEffect(() => {
    if (authUser) {
      if (!isEditingRef.current) {
        setName(authUser.name || '');
        setPhone(authUser.phone || '');
        setCountry(authUser.country || 'Sri Lanka');
        setAddress(authUser.address || '');
      }
    } else {
      isEditingRef.current = false;
      setIsEditing(false);
      setErrorMessage('');
      setSuccessMessage('');
    }
  }, [authUser]);

  // Load fresh profile details from GET /api/users/profile when authenticated
  useEffect(() => {
    let active = true;
    async function loadFreshProfile() {
      if (!isLoggedIn || !auth?.refreshProfile) return;
      setIsLoadingProfile(true);
      try {
        await auth.refreshProfile();
      } catch (err) {
        if (active && !isSessionInvalidationError(err)) {
          setErrorMessage(err?.message || 'Unable to refresh profile from server.');
        }
      } finally {
        if (active) setIsLoadingProfile(false);
      }
    }
    loadFreshProfile();
    return () => {
      active = false;
    };
  }, [isLoggedIn]);

  const validateProfileForm = () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedCountry = country.trim();
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      return 'Full name must be between 2 and 100 characters.';
    }
    if (trimmedPhone.length > 0 && !PHONE_REGEX.test(trimmedPhone)) {
      return 'Phone number must be 6 to 25 valid characters (digits, +, spaces, hyphens).';
    }
    if (trimmedCountry.length > 100) {
      return 'Country must be under 100 characters.';
    }
    if (trimmedAddress.length > 300) {
      return 'Address must be under 300 characters.';
    }
    return '';
  };

  const handleSaveProfile = async () => {
    if (isSaving) return;
    setErrorMessage('');
    setSuccessMessage('');

    const validationError = validateProfileForm();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSaving(true);
    try {
      await auth.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        country: country.trim() || 'Sri Lanka',
        address: address.trim(),
      });
      isEditingRef.current = false;
      setIsEditing(false);
      setSuccessMessage('Your guest profile has been updated.');
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to update profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelEdit = () => {
    if (authUser) {
      setName(authUser.name || '');
      setPhone(authUser.phone || '');
      setCountry(authUser.country || 'Sri Lanka');
      setAddress(authUser.address || '');
    }
    setErrorMessage('');
    isEditingRef.current = false;
    setIsEditing(false);
  };

  const handleSignOutPress = async () => {
    if (onSignOut) {
      await onSignOut();
    } else if (auth?.logout) {
      await auth.logout();
    }
  };

  const initials = (authUser?.name || 'RG')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FAF9F4" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Text style={styles.brand}>TENZAL</Text>
            <Text style={styles.heading}>Guest Profile</Text>
          </View>

          {isLoggedIn && authUser ? (
            <>
              {/* Profile Identity Card */}
              <View style={styles.profileCard}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarInitials}>{initials}</Text>
                </View>
                <View style={styles.profileInfo}>
                  <Text style={styles.profileName}>{authUser.name || 'Resort Guest'}</Text>
                  <Text style={styles.profileEmail}>{authUser.email || ''}</Text>
                  {authUser.role ? (
                    <View style={styles.roleBadge}>
                      <Text style={styles.roleText}>{String(authUser.role).toUpperCase()}</Text>
                    </View>
                  ) : null}
                </View>
                {!isEditing && (
                  <TouchableOpacity
                    style={styles.editToggleBtn}
                    activeOpacity={0.75}
                    onPress={() => {
                      setSuccessMessage('');
                      setErrorMessage('');
                      isEditingRef.current = true;
                      setIsEditing(true);
                    }}
                  >
                    <Ionicons name="create-outline" size={16} color="#347F8C" />
                    <Text style={styles.editToggleText}>Edit</Text>
                  </TouchableOpacity>
                )}
              </View>

              {isLoadingProfile && (
                <View style={styles.loadingBanner}>
                  <ActivityIndicator size="small" color="#347F8C" />
                  <Text style={styles.loadingBannerText}>Syncing profile details...</Text>
                </View>
              )}

              {errorMessage ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle-outline" size={16} color="#C53030" />
                  <Text style={styles.errorBannerText}>{errorMessage}</Text>
                </View>
              ) : null}

              {successMessage ? (
                <View style={styles.successBanner}>
                  <Ionicons name="checkmark-circle-outline" size={16} color="#15803D" />
                  <Text style={styles.successBannerText}>{successMessage}</Text>
                </View>
              ) : null}

              {/* Profile Details / Editor Card */}
              <View style={styles.detailsCard}>
                <Text style={styles.sectionTitle}>
                  {isEditing ? 'Edit Profile Details' : 'Profile Details'}
                </Text>

                {isEditing ? (
                  <>
                    <Text style={styles.fieldLabel}>FULL NAME *</Text>
                    <TextInput
                      style={styles.textInput}
                      value={name}
                      onChangeText={(text) => {
                        setName(text);
                        if (errorMessage) setErrorMessage('');
                      }}
                      placeholder="Full Name"
                      placeholderTextColor="#99958E"
                      editable={!isSaving}
                    />

                    <Text style={styles.fieldLabel}>PHONE NUMBER</Text>
                    <TextInput
                      style={styles.textInput}
                      value={phone}
                      onChangeText={(text) => {
                        setPhone(text);
                        if (errorMessage) setErrorMessage('');
                      }}
                      placeholder="+94 77 123 4567"
                      placeholderTextColor="#99958E"
                      keyboardType="phone-pad"
                      editable={!isSaving}
                    />

                    <Text style={styles.fieldLabel}>COUNTRY</Text>
                    <TextInput
                      style={styles.textInput}
                      value={country}
                      onChangeText={setCountry}
                      placeholder="Sri Lanka"
                      placeholderTextColor="#99958E"
                      editable={!isSaving}
                    />

                    <Text style={styles.fieldLabel}>RESIDENCE ADDRESS</Text>
                    <TextInput
                      style={[styles.textInput, styles.multilineInput]}
                      value={address}
                      onChangeText={setAddress}
                      placeholder="Street, City"
                      placeholderTextColor="#99958E"
                      multiline
                      editable={!isSaving}
                    />

                    <View style={styles.editActionsRow}>
                      <TouchableOpacity
                        style={styles.cancelBtn}
                        activeOpacity={0.8}
                        onPress={handleCancelEdit}
                        disabled={isSaving}
                      >
                        <Text style={styles.cancelBtnText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.saveBtn, isSaving && { opacity: 0.7 }]}
                        activeOpacity={0.85}
                        onPress={handleSaveProfile}
                        disabled={isSaving}
                      >
                        {isSaving ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.saveBtnText}>Save Changes</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <View style={styles.readOnlyList}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Phone</Text>
                      <Text style={styles.detailValue}>{authUser.phone || 'Not provided'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Country</Text>
                      <Text style={styles.detailValue}>{authUser.country || 'Sri Lanka'}</Text>
                    </View>
                    <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                      <Text style={styles.detailLabel}>Address</Text>
                      <Text style={styles.detailValue}>{authUser.address || 'Not provided'}</Text>
                    </View>
                  </View>
                )}
              </View>
            </>
          ) : (
            <View style={styles.guestCard}>
              <Text style={styles.guestTitle}>Sign in to your TENZAL account</Text>
              <Text style={styles.guestDesc}>
                Access your saved itineraries, edit your guest profile, view in-room dining order history, and manage resort bookings.
              </Text>
              <View style={styles.authButtonsRow}>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  activeOpacity={0.85}
                  onPress={onSignIn}
                >
                  <Text style={styles.primaryBtnText}>Sign in</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  activeOpacity={0.85}
                  onPress={onCreateAccount}
                >
                  <Text style={styles.secondaryBtnText}>Create account</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.menuSection}>
            <TouchableOpacity
              style={styles.menuRow}
              activeOpacity={0.75}
              onPress={onOpenFoodMenu}
            >
              <Ionicons name="restaurant-outline" size={20} color="#347F8C" />
              <Text style={styles.menuRowText}>In-Room Dining & Orders</Text>
              <Ionicons name="chevron-forward" size={18} color="#99958E" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.menuRow, { borderBottomWidth: 0 }]}
              activeOpacity={0.75}
              onPress={onOpenSavedPlans}
            >
              <Ionicons name="map-outline" size={20} color="#347F8C" />
              <Text style={styles.menuRowText}>Saved Day Plans</Text>
              <Ionicons name="chevron-forward" size={18} color="#99958E" />
            </TouchableOpacity>
          </View>

          {isLoggedIn && (
            <TouchableOpacity
              style={styles.logoutBtn}
              activeOpacity={0.85}
              onPress={handleSignOutPress}
            >
              <Ionicons name="log-out-outline" size={18} color="#C53030" />
              <Text style={styles.logoutBtnText}>Sign out</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <BottomNavigation activeTab="Profile" onTabPress={onTabPress} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F4',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  header: {
    marginBottom: 20,
  },
  brand: {
    color: '#347F8C',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 4,
  },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: '#263B39',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EAE8E0',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#EDF2ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarInitials: {
    fontSize: 18,
    fontWeight: '700',
    color: '#347F8C',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#263B39',
  },
  profileEmail: {
    fontSize: 13,
    color: '#77766F',
    marginTop: 2,
  },
  roleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EDF2ED',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 6,
  },
  roleText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#347F8C',
  },
  editToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EDF2ED',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  editToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#347F8C',
  },
  loadingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  loadingBannerText: {
    fontSize: 12,
    color: '#5E7480',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorBannerText: {
    color: '#C53030',
    fontSize: 13,
    flex: 1,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  successBannerText: {
    color: '#15803D',
    fontSize: 13,
    flex: 1,
  },
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EAE8E0',
    borderRadius: 16,
    padding: 18,
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#263B39',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginBottom: 12,
  },
  readOnlyList: {
    gap: 2,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F1EA',
    gap: 12,
  },
  detailLabel: {
    fontSize: 13,
    color: '#77766F',
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#263B39',
    flex: 1,
    textAlign: 'right',
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#77766F',
    marginTop: 10,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#FAF9F4',
    borderWidth: 1,
    borderColor: '#E5E2DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#263B39',
  },
  multilineInput: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
  editActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#EDF2ED',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#347F8C',
    fontWeight: '700',
    fontSize: 14,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: '#347F8C',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  guestCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EAE8E0',
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
  },
  guestTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#263B39',
    marginBottom: 6,
  },
  guestDesc: {
    fontSize: 13,
    color: '#77766F',
    lineHeight: 19,
    marginBottom: 16,
  },
  authButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#347F8C',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#EDF2ED',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#347F8C',
    fontWeight: '700',
    fontSize: 14,
  },
  menuSection: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EAE8E0',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F1EA',
  },
  menuRowText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 14,
    fontWeight: '600',
    color: '#263B39',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 14,
    paddingVertical: 14,
  },
  logoutBtnText: {
    color: '#C53030',
    fontWeight: '700',
    fontSize: 14,
    marginLeft: 8,
  },
});
