import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  BackHandler,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from './context/AuthContext';
import { COLORS, SERIF_FONT } from './theme/tokens';
import HomeScreen from './screens/HomeScreen';
import RoomsScreen from './screens/RoomsScreen';
import RoomDetailsScreen from './screens/RoomDetailsScreen';
import RoomBookingScreen from './screens/RoomBookingScreen';
import BookingConfirmationScreen from './screens/BookingConfirmationScreen';
import MyBookingsScreen from './screens/MyBookingsScreen';
import ProfileScreen from './screens/ProfileScreen';
import AboutUsScreen from './screens/AboutUsScreen';
import DestinationListScreen from './screens/DestinationListScreen';
import DestinationDetailsScreen from './screens/DestinationDetailsScreen';
import FoodMenuScreen from './screens/FoodMenuScreen';
import PlanMyDayHomeScreen from './screens/PlanMyDayHomeScreen';
import PlanMyDayFormScreen from './screens/PlanMyDayFormScreen';
import PlanMyDayBudgetScreen from './screens/PlanMyDayBudgetScreen';
import PlanMyDayInterestsScreen from './screens/PlanMyDayInterestsScreen';
import PlanMyDayTravelScreen from './screens/PlanMyDayTravelScreen';
import PlanMyDayTravellersScreen from './screens/PlanMyDayTravellersScreen';
import PlanMyDaySummaryScreen from './screens/PlanMyDaySummaryScreen';
import LoginScreen from './screens/LoginScreen';
import CreateAccountScreen from './screens/CreateAccountScreen';
import ForgotPasswordScreen from './screens/ForgotPasswordScreen';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import PlanSavedScreen from './screens/PlanSavedScreen';
import SavedPlansScreen from './screens/SavedPlansScreen';

const MAIN_TABS = new Set(['Home', 'Rooms', 'Explore', 'Plan', 'Profile']);

const DEFAULT_PLAN_PREFERENCES = {
  duration: 'Full Day',
  custom_hours: null,
  budget_lkr: 25000,
  interests: ['Nature', 'Food'],
  travel_mode: 'Tuk-Tuk',
  travellers: 2,
};

function AppContent() {
  const {
    user: authUser,
    isAuthenticated: isLoggedIn,
    isRestoring,
    authNotice,
    clearAuthNotice,
    login: loginGuest,
    register: registerGuest,
    logout: logoutGuest,
  } = useAuth();

  const [screenStack, setScreenStack] = useState(['Home']);
  const currentScreen = screenStack[screenStack.length - 1] || 'Home';

  const [selectedDestination, setSelectedDestination] = useState(null);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [authReturnScreen, setAuthReturnScreen] = useState('Profile');
  const [planPreferences, setPlanPreferences] = useState(DEFAULT_PLAN_PREFERENCES);
  const [selectedSavedPlan, setSelectedSavedPlan] = useState(null);

  const navigateTo = useCallback((screenName, { replace = false } = {}) => {
    const target = screenName || 'Home';
    if (target !== 'DestinationDetails' && target !== 'Explore') {
      setSelectedDestination(null);
    }
    setScreenStack((prev) => {
      if (MAIN_TABS.has(target)) {
        return target === 'Home' ? ['Home'] : ['Home', target];
      }
      if (replace) {
        return [...prev.slice(0, -1), target];
      }
      if (prev[prev.length - 1] === target) {
        return prev;
      }
      return [...prev, target];
    });
  }, []);

  const goBack = useCallback(() => {
    if (currentScreen === 'Explore' && selectedDestination) {
      setSelectedDestination(null);
      return true;
    }
    if (screenStack.length > 1) {
      setScreenStack((prev) => prev.slice(0, -1));
      return true;
    }
    return false;
  }, [currentScreen, selectedDestination, screenStack.length]);

  // Handle Android hardware back button
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      return goBack();
    });
    return () => subscription.remove();
  }, [goBack]);

  const handleTabPress = useCallback(
    (tabName) => {
      if (MAIN_TABS.has(tabName)) {
        setSelectedDestination(null);
        navigateTo(tabName);
      }
    },
    [navigateTo]
  );

  const openAuthScreen = useCallback(
    (targetScreen, returnTo) => {
      setAuthReturnScreen(returnTo || currentScreen || 'Profile');
      navigateTo(targetScreen);
    },
    [currentScreen, navigateTo]
  );

  const handleSignIn = async ({ email, password }) => {
    await loginGuest({ email, password });
    clearAuthNotice();
    navigateTo(authReturnScreen || 'Profile', { replace: true });
  };

  const handleSignUp = async ({ fullName, email, phoneNumber, password }) => {
    await registerGuest({
      name: fullName,
      email,
      phone: phoneNumber,
      password,
    });
    clearAuthNotice();
    navigateTo(authReturnScreen || 'Profile', { replace: true });
  };

  const handleSignOut = async () => {
    await logoutGuest();
    navigateTo('Profile');
  };

  const navigationProp = {
    navigate: (screenName) => navigateTo(screenName),
    goBack: () => {
      if (!goBack()) navigateTo('Home');
    },
  };

  // Prevent cold-boot unauthenticated flash while SecureStore / /auth/me resolves
  if (isRestoring) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar style="dark" />
        <Text style={styles.splashBrand}>TENZAL</Text>
        <Text style={styles.splashSub}>LUXURY RESORT · HAPUTALE</Text>
        <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 22 }} />
      </View>
    );
  }

  const renderScreen = () => {
    // Food Ordering Flow
    if (currentScreen === 'FoodMenu') {
      return (
        <FoodMenuScreen
          navigation={navigationProp}
          onBack={() => {
            if (!goBack()) navigateTo('Home');
          }}
          onOpenRooms={() => navigateTo('Rooms')}
        />
      );
    }

    // About Resort
    if (currentScreen === 'AboutUs') {
      return (
        <AboutUsScreen
          onBack={() => {
            if (!goBack()) navigateTo('Home');
          }}
        />
      );
    }

    // Explore / Destinations Flow
    if (currentScreen === 'Explore') {
      if (selectedDestination) {
        return (
          <DestinationDetailsScreen
            destination={selectedDestination}
            onBack={() => setSelectedDestination(null)}
          />
        );
      }
      return (
        <DestinationListScreen
          onDestinationPress={(destination) => setSelectedDestination(destination)}
          onTabPress={handleTabPress}
        />
      );
    }

    // My Bookings Flow
    if (currentScreen === 'MyBookings') {
      return (
        <MyBookingsScreen
          onBack={() => {
            if (!goBack()) navigateTo('Profile');
          }}
          onBrowseRooms={() => navigateTo('Rooms')}
          onRequireLogin={() => openAuthScreen('Login', 'MyBookings')}
        />
      );
    }

    // Room Booking Flow
    if (currentScreen === 'BookingConfirmation') {
      return (
        <BookingConfirmationScreen
          booking={confirmedBooking}
          onReturnHome={() => navigateTo('Home')}
          onBrowseRooms={() => navigateTo('Rooms')}
          onViewMyBookings={() => navigateTo('MyBookings')}
        />
      );
    }

    if (currentScreen === 'RoomBooking') {
      return (
        <RoomBookingScreen
          room={selectedRoom}
          authUser={authUser}
          onBack={() => navigateTo('RoomDetails')}
          onRequireLogin={() => openAuthScreen('Login', 'RoomBooking')}
          onBookingConfirmed={(booking) => {
            setConfirmedBooking(booking);
            navigateTo('BookingConfirmation', { replace: true });
          }}
        />
      );
    }

    if (currentScreen === 'RoomDetails') {
      return (
        <RoomDetailsScreen
          room={selectedRoom}
          isLoggedIn={isLoggedIn}
          onBack={() => navigateTo('Rooms')}
          onBookRoom={(room) => {
            setSelectedRoom(room);
            navigateTo('RoomBooking');
          }}
          onRequireLogin={(room) => {
            if (room) setSelectedRoom(room);
            openAuthScreen('Login', 'RoomBooking');
          }}
        />
      );
    }

    if (currentScreen === 'Rooms') {
      return (
        <RoomsScreen
          isLoggedIn={isLoggedIn}
          onTabPress={handleTabPress}
          onSelectRoom={(room) => {
            setSelectedRoom(room);
            navigateTo('RoomDetails');
          }}
          onRequireLogin={() => openAuthScreen('Login', 'Rooms')}
        />
      );
    }

    // Profile Flow
    if (currentScreen === 'Profile') {
      return (
        <ProfileScreen
          isLoggedIn={isLoggedIn}
          authUser={authUser}
          onTabPress={handleTabPress}
          onSignIn={() => openAuthScreen('Login', 'Profile')}
          onCreateAccount={() => openAuthScreen('CreateAccount', 'Profile')}
          onSignOut={handleSignOut}
          onOpenMyBookings={() => {
            if (isLoggedIn) {
              navigateTo('MyBookings');
            } else {
              openAuthScreen('Login', 'MyBookings');
            }
          }}
          onOpenSavedPlans={() => {
            if (isLoggedIn) {
              navigateTo('SavedPlans');
            } else {
              openAuthScreen('Login', 'SavedPlans');
            }
          }}
          onOpenFoodMenu={() => navigateTo('FoodMenu')}
          onOpenAbout={() => navigateTo('AboutUs')}
        />
      );
    }

    // Authentication & Recovery Flows
    if (currentScreen === 'ForgotPassword') {
      return (
        <ForgotPasswordScreen
          onBack={() => navigateTo('Login', { replace: true })}
          onOpenResetPassword={() => navigateTo('ResetPassword')}
        />
      );
    }

    if (currentScreen === 'ResetPassword') {
      return (
        <ResetPasswordScreen
          onBack={() => navigateTo('ForgotPassword', { replace: true })}
          onResetSuccess={() => navigateTo('Login', { replace: true })}
        />
      );
    }

    if (currentScreen === 'CreateAccount') {
      return (
        <CreateAccountScreen
          navigation={navigationProp}
          onBack={() => navigateTo(authReturnScreen || 'Home')}
          onSignUp={handleSignUp}
          onSignInLink={() => navigateTo('Login', { replace: true })}
        />
      );
    }

    if (currentScreen === 'Login') {
      return (
        <LoginScreen
          navigation={navigationProp}
          apiError={authNotice}
          onBack={() => {
            clearAuthNotice();
            navigateTo(authReturnScreen || 'Home');
          }}
          onSignIn={handleSignIn}
          onForgotPassword={() => navigateTo('ForgotPassword')}
          onCreateAccount={() => navigateTo('CreateAccount', { replace: true })}
        />
      );
    }

    // Plan My Day Flow (real shared wizard state)
    if (currentScreen === 'SavedPlans') {
      return (
        <SavedPlansScreen
          navigation={navigationProp}
          onBack={() => {
            if (!goBack()) navigateTo(isLoggedIn ? 'Profile' : 'Plan');
          }}
          onSelectPlan={(plan) => {
            setSelectedSavedPlan(plan);
            navigateTo('Summary');
          }}
          onCreatePlan={() => {
            setSelectedSavedPlan(null);
            navigateTo('Form');
          }}
          onRequireLogin={() => openAuthScreen('Login', 'SavedPlans')}
        />
      );
    }

    if (currentScreen === 'PlanSaved') {
      return (
        <PlanSavedScreen
          navigation={navigationProp}
          onViewItinerary={() => navigateTo('SavedPlans', { replace: true })}
          onBackToHome={() => navigateTo('Home')}
        />
      );
    }

    if (currentScreen === 'Summary') {
      return (
        <PlanMyDaySummaryScreen
          isLoggedIn={isLoggedIn}
          preferences={planPreferences}
          savedPlan={selectedSavedPlan}
          navigation={navigationProp}
          onBack={() => {
            if (selectedSavedPlan) {
              setSelectedSavedPlan(null);
              navigateTo('SavedPlans');
            } else {
              navigateTo('Travellers');
            }
          }}
          onEdit={() => {
            setSelectedSavedPlan(null);
            navigateTo('Form');
          }}
          onLogin={() => openAuthScreen('Login', 'Summary')}
          onCreateAccount={() => openAuthScreen('CreateAccount', 'Summary')}
          onSavePlanDirect={() => {
            setSelectedSavedPlan(null);
            navigateTo('PlanSaved');
          }}
          onViewSavedPlansDirect={() => navigateTo('SavedPlans')}
        />
      );
    }

    if (currentScreen === 'Travellers') {
      return (
        <PlanMyDayTravellersScreen
          navigation={navigationProp}
          initialTravellers={planPreferences.travellers}
          onBack={() => navigateTo('Travel')}
          onNext={(travellers) => {
            setPlanPreferences((prev) => ({ ...prev, travellers }));
            setSelectedSavedPlan(null);
            navigateTo('Summary');
          }}
        />
      );
    }

    if (currentScreen === 'Travel') {
      return (
        <PlanMyDayTravelScreen
          navigation={navigationProp}
          initialTravelMode={planPreferences.travel_mode}
          onBack={() => navigateTo('Interests')}
          onNext={(travelMode) => {
            setPlanPreferences((prev) => ({ ...prev, travel_mode: travelMode }));
            navigateTo('Travellers');
          }}
        />
      );
    }

    if (currentScreen === 'Interests') {
      return (
        <PlanMyDayInterestsScreen
          navigation={navigationProp}
          initialInterests={planPreferences.interests}
          onBack={() => navigateTo('Budget')}
          onNext={(interests) => {
            setPlanPreferences((prev) => ({ ...prev, interests }));
            navigateTo('Travel');
          }}
        />
      );
    }

    if (currentScreen === 'Budget') {
      return (
        <PlanMyDayBudgetScreen
          navigation={navigationProp}
          initialBudget={planPreferences.budget_lkr}
          onBack={() => navigateTo('Form')}
          onNext={(budgetLkr) => {
            setPlanPreferences((prev) => ({ ...prev, budget_lkr: budgetLkr }));
            navigateTo('Interests');
          }}
        />
      );
    }

    if (currentScreen === 'Form') {
      return (
        <PlanMyDayFormScreen
          navigation={navigationProp}
          initialDuration={planPreferences.duration}
          initialCustomHours={planPreferences.custom_hours || 5}
          onBack={() => navigateTo('Plan')}
          onNext={({ duration, custom_hours }) => {
            setPlanPreferences((prev) => ({ ...prev, duration, custom_hours }));
            navigateTo('Budget');
          }}
        />
      );
    }

    if (currentScreen === 'Plan') {
      return (
        <PlanMyDayHomeScreen
          navigation={navigationProp}
          onNavigateToForm={() => {
            setSelectedSavedPlan(null);
            navigateTo('Form');
          }}
          onBack={() => navigateTo('Home')}
          onTabPress={handleTabPress}
        />
      );
    }

    // Default: Home Tab
    return (
      <HomeScreen
        isLoggedIn={isLoggedIn}
        authUser={authUser}
        onTabPress={handleTabPress}
        onOpenFoodMenu={() => navigateTo('FoodMenu')}
        onOpenExplore={() => navigateTo('Explore')}
        onOpenPlan={() => navigateTo('Plan')}
        onOpenRooms={() => navigateTo('Rooms')}
        onOpenMyBookings={() => {
          if (isLoggedIn) {
            navigateTo('MyBookings');
          } else {
            openAuthScreen('Login', 'MyBookings');
          }
        }}
        onOpenAbout={() => navigateTo('AboutUs')}
        onOpenLogin={() => openAuthScreen('Login', 'Home')}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      {renderScreen()}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  splashContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  splashBrand: {
    fontFamily: SERIF_FONT,
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: 6,
    color: COLORS.primaryDark,
  },
  splashSub: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 2.2,
    color: COLORS.primary,
    marginTop: 8,
  },
});
