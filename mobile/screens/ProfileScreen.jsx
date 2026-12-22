import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  ActivityIndicator,
  Modal,
  StyleSheet,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation from '../components/BottomNavigation';
import { useAuth } from '../context/AuthContext';
import { isSessionInvalidationError } from '../services/authStorage';
import { COLORS, SERIF_FONT } from '../theme/tokens';

const PHONE_REGEX = /^[\d\s+\-().]{6,25}$/;
const DOB_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export default function ProfileScreen({
  isLoggedIn: isLoggedInProp,
  authUser: authUserProp,
  onTabPress,
  onSignIn,
  onCreateAccount,
  onSignOut,
  onOpenMyBookings,
  onOpenSavedPlans,
  onOpenFoodMenu,
  onOpenAbout,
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
  const [dateOfBirth, setDateOfBirth] = useState('');

  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Change Password modal state
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isChangingPw, setIsChangingPw] = useState(false);
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    isEditingRef.current = isEditing;
  }, [isEditing]);

  useEffect(() => {
    if (authUser) {
      if (!isEditingRef.current) {
        setName(authUser.name || '');
        setPhone(authUser.phone || '');
        setCountry(authUser.country || 'Sri Lanka');
        setAddress(authUser.address || '');
        setDateOfBirth(authUser.date_of_birth ? String(authUser.date_of_birth).slice(0, 10) : '');
      }
    } else {
      isEditingRef.current = false;
      setIsEditing(false);
      setErrorMessage('');
      setSuccessMessage('');
    }
  }, [authUser]);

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
    const trimmedDob = dateOfBirth.trim();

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
    if (trimmedDob.length > 0 && !DOB_REGEX.test(trimmedDob)) {
      return 'Date of birth must be in YYYY-MM-DD format (or left blank).';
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
        date_of_birth: dateOfBirth.trim() ? dateOfBirth.trim() : null,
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
      setDateOfBirth(authUser.date_of_birth ? String(authUser.date_of_birth).slice(0, 10) : '');
    }
    setErrorMessage('');
    isEditingRef.current = false;
    setIsEditing(false);
  };

  const handleChangePasswordSubmit = async () => {
    if (isChangingPw) return;
    setPwError('');

    if (!currentPassword) {
      setPwError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPwError('New password must be at least 8 characters with 1 uppercase letter and 1 number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwError('New password must be different from your current password.');
      return;
    }

    setIsChangingPw(true);
    try {
      await auth.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setPwModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      if (onSignIn) {
        onSignIn();
      }
    } catch (err) {
      setPwError(err?.message || 'Failed to update password.');
    } finally {
      setIsChangingPw(false);
    }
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
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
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
                    <Ionicons name="create-outline" size={16} color={COLORS.primary} />
                    <Text style={styles.editToggleText}>Edit</Text>
                  </TouchableOpacity>
                )}
              </View>

              {isLoadingProfile && (
                <View style={styles.loadingBanner}>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                  <Text style={styles.loadingBannerText}>Syncing profile details...</Text>
                </View>
              )}

              {errorMessage ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
                  <Text style={styles.errorBannerText}>{errorMessage}</Text>
                </View>
              ) : null}

              {successMessage ? (
                <View style={styles.successBanner}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={COLORS.success} />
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
                      placeholderTextColor={COLORS.textMuted}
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
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="phone-pad"
                      editable={!isSaving}
                    />

                    <Text style={styles.fieldLabel}>DATE OF BIRTH (YYYY-MM-DD)</Text>
                    <TextInput
                      style={styles.textInput}
                      value={dateOfBirth}
                      onChangeText={(text) => {
                        setDateOfBirth(text);
                        if (errorMessage) setErrorMessage('');
                      }}
                      placeholder="Optional (e.g. 1995-06-15)"
                      placeholderTextColor={COLORS.textMuted}
                      autoCapitalize="none"
                      editable={!isSaving}
                    />

                    <Text style={styles.fieldLabel}>COUNTRY</Text>
                    <TextInput
                      style={styles.textInput}
                      value={country}
                      onChangeText={setCountry}
                      placeholder="Sri Lanka"
                      placeholderTextColor={COLORS.textMuted}
                      editable={!isSaving}
                    />

                    <Text style={styles.fieldLabel}>RESIDENCE ADDRESS</Text>
                    <TextInput
                      style={[styles.textInput, styles.multilineInput]}
                      value={address}
                      onChangeText={setAddress}
                      placeholder="Street, City"
                      placeholderTextColor={COLORS.textMuted}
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
                          <ActivityIndicator size="small" color={COLORS.white} />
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
                      <Text style={styles.detailLabel}>Date of Birth</Text>
                      <Text style={styles.detailValue}>
                        {authUser.date_of_birth ? String(authUser.date_of_birth).slice(0, 10) : 'Not provided'}
                      </Text>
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
                Access your bookings, saved itineraries, edit your guest profile, and place stay-verified in-room dining orders.
              </Text>
              <View style={styles.authButtonsRow}>
                <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.85} onPress={onSignIn}>
                  <Text style={styles.primaryBtnText}>Sign in</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryBtn} activeOpacity={0.85} onPress={onCreateAccount}>
                  <Text style={styles.secondaryBtnText}>Create account</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.menuSection}>
            <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={onOpenMyBookings}>
              <Ionicons name="key-outline" size={20} color={COLORS.primary} />
              <Text style={styles.menuRowText}>My Room Bookings</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={onOpenFoodMenu}>
              <Ionicons name="restaurant-outline" size={20} color={COLORS.primary} />
              <Text style={styles.menuRowText}>In-Room Dining & Orders</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuRow} activeOpacity={0.75} onPress={onOpenSavedPlans}>
              <Ionicons name="map-outline" size={20} color={COLORS.primary} />
              <Text style={styles.menuRowText}>Saved Day Plans</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>

            {isLoggedIn && (
              <TouchableOpacity
                style={styles.menuRow}
                activeOpacity={0.75}
                onPress={() => {
                  setPwError('');
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPwModalOpen(true);
                }}
              >
                <Ionicons name="lock-closed-outline" size={20} color={COLORS.primary} />
                <Text style={styles.menuRowText}>Change Password</Text>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.menuRow, { borderBottomWidth: 0 }]}
              activeOpacity={0.75}
              onPress={onOpenAbout}
            >
              <Ionicons name="information-circle-outline" size={20} color={COLORS.primary} />
              <Text style={styles.menuRowText}>About TENZAL Resort</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>

          {isLoggedIn && (
            <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.85} onPress={handleSignOutPress}>
              <Ionicons name="log-out-outline" size={18} color={COLORS.danger} />
              <Text style={styles.logoutBtnText}>Sign out</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Change Password Modal */}
      <Modal
        visible={pwModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => !isChangingPw && setPwModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Change Password</Text>
              <TouchableOpacity onPress={() => !isChangingPw && setPwModalOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              Changing your password signs out existing sessions across devices.
            </Text>

            {pwError ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
                <Text style={styles.errorBannerText}>{pwError}</Text>
              </View>
            ) : null}

            <Text style={styles.fieldLabel}>CURRENT PASSWORD</Text>
            <TextInput
              style={styles.textInput}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry={!showPasswords}
              placeholder="Enter current password"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              editable={!isChangingPw}
            />

            <Text style={styles.fieldLabel}>NEW PASSWORD</Text>
            <TextInput
              style={styles.textInput}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showPasswords}
              placeholder="Min. 8 chars, 1 uppercase, 1 number"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              editable={!isChangingPw}
            />

            <Text style={styles.fieldLabel}>CONFIRM NEW PASSWORD</Text>
            <TextInput
              style={styles.textInput}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPasswords}
              placeholder="Repeat new password"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              editable={!isChangingPw}
            />

            <TouchableOpacity
              style={styles.showPwRow}
              onPress={() => setShowPasswords((v) => !v)}
            >
              <Ionicons
                name={showPasswords ? 'eye-outline' : 'eye-off-outline'}
                size={16}
                color={COLORS.primary}
              />
              <Text style={styles.showPwText}>{showPasswords ? 'Hide passwords' : 'Show passwords'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, { marginTop: 14 }, isChangingPw && { opacity: 0.7 }]}
              onPress={handleChangePasswordSubmit}
              disabled={isChangingPw}
            >
              {isChangingPw ? (
                <ActivityIndicator size="small" color={COLORS.white} />
              ) : (
                <Text style={styles.saveBtnText}>Update Password</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BottomNavigation activeTab="Profile" onTabPress={onTabPress} />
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
    paddingTop: 20,
    paddingBottom: 28,
  },
  header: {
    marginBottom: 20,
  },
  brand: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 4,
  },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.text,
    fontFamily: SERIF_FONT,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarInitials: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.primary,
    fontFamily: SERIF_FONT,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
  },
  profileEmail: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  roleBadge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 6,
  },
  roleText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primary,
  },
  editToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  editToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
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
    color: COLORS.textSecondary,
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
    color: COLORS.danger,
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
    color: COLORS.success,
    fontSize: 13,
    flex: 1,
  },
  detailsCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 18,
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
    fontFamily: SERIF_FONT,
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
    borderBottomColor: COLORS.borderLight,
    gap: 12,
  },
  detailLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    flex: 1,
    textAlign: 'right',
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.textSecondary,
    marginTop: 10,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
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
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 14,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  guestCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
  },
  guestTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 6,
  },
  guestDesc: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: 16,
  },
  authButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 14,
  },
  menuSection: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  menuRowText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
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
    color: COLORS.danger,
    fontWeight: '700',
    fontSize: 14,
    marginLeft: 8,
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
    marginBottom: 6,
  },
  modalTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.text,
  },
  modalSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  showPwRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  showPwText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.primary,
  },
});
