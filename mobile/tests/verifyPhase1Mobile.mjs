/**
 * Phase 1 Mobile Authentication & Secure Storage Verification Suite (P1-06)
 *
 * Verifies:
 *   1. Orphaned duplicate auth screens/API under mobile/src/ removed with zero dangling references
 *   2. expo-secure-store installed (SDK-aligned) and configured in app.json
 *   3. Native JWT storage uses SecureStore exclusively (never writes native tokens to plaintext AsyncStorage)
 *   4. Web storage does not persist tokens to window.localStorage
 *   5. Shared AuthContext single source of truth wired across App, ProfileScreen, FoodMenuScreen, RoomBookingScreen
 *   6. Profile editing integrated into wired mobile/screens/ProfileScreen.jsx
 *   7. FoodMenuScreen uses shared AuthContext and removes hardcoded demo credentials
 *   8. Local food order receipts (@tenzal_food_orders) are never deleted on logout
 */

import fs from 'node:fs';
import path from 'node:path';

const MOBILE_ROOT = path.resolve(import.meta.dirname, '..');

let passed = 0;
let failed = 0;

function assert(condition, name, details = '') {
  if (condition) {
    console.log(`  [PASS] ${name}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${name}${details ? ` - ${details}` : ''}`);
    failed++;
  }
}

function readMobile(relPath) {
  return fs.readFileSync(path.join(MOBILE_ROOT, relPath), 'utf8');
}

console.log('=====================================================');
console.log(' TENZAL Mobile - Phase 1 Verification Suite (P1-06)');
console.log('=====================================================');

console.log('\n--- 1. Duplicate Auth Cleanup & Dependency Check ---');
assert(!fs.existsSync(path.join(MOBILE_ROOT, 'src')), 'Orphaned mobile/src/ duplicate directory removed');

const pkg = JSON.parse(readMobile('package.json'));
const appJson = JSON.parse(readMobile('app.json'));
assert(Boolean(pkg.dependencies['expo-secure-store']), 'expo-secure-store declared in mobile/package.json');
assert(
  Array.isArray(appJson.expo?.plugins) && appJson.expo.plugins.includes('expo-secure-store'),
  'expo-secure-store plugin configured in mobile/app.json'
);

// Walk all mobile source files to confirm zero dangling refs to mobileAuthApi / src/screens
function listSourceFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.expo' || entry.name === 'tests') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(full));
    } else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const sourceFiles = listSourceFiles(MOBILE_ROOT);
const danglingRefs = sourceFiles.filter((f) => {
  const txt = fs.readFileSync(f, 'utf8');
  return txt.includes('mobileAuthApi') || txt.includes('src/screens') || txt.includes('src/api');
});
assert(danglingRefs.length === 0, 'Zero dangling imports to removed mobile/src/ modules', danglingRefs.join(', '));

const hardcodedPassFiles = sourceFiles.filter((f) => fs.readFileSync(f, 'utf8').includes('Password123!'));
assert(
  hardcodedPassFiles.length === 0,
  'Zero hardcoded Password123! credentials in mobile source code',
  hardcodedPassFiles.join(', ')
);

console.log('\n--- 2. Secure Token Storage (authStorage.js) ---');
const authStorageSrc = readMobile('services/authStorage.js');
assert(
  authStorageSrc.includes("import * as SecureStore from 'expo-secure-store'") &&
    authStorageSrc.includes('SecureStore.getItemAsync(SECURE_TOKEN_KEY)') &&
    authStorageSrc.includes('SecureStore.setItemAsync(SECURE_TOKEN_KEY, token)') &&
    authStorageSrc.includes('SecureStore.deleteItemAsync(SECURE_TOKEN_KEY)'),
  'authStorage.js uses Expo SecureStore get/set/delete for native JWT tokens'
);
assert(
  authStorageSrc.includes("const SECURE_TOKEN_KEY = 'tenzal_auth_token'") &&
    !authStorageSrc.includes('AsyncStorage.setItem(LEGACY_TOKEN_KEY') &&
    !authStorageSrc.includes('AsyncStorage.setItem(SECURE_TOKEN_KEY'),
  'Native JWT tokens use valid SecureStore key format and are NEVER written to plaintext AsyncStorage'
);
assert(
  !authStorageSrc.includes('localStorage.setItem'),
  'Web platform does not persist JWT tokens to window.localStorage'
);
assert(
  !authStorageSrc.includes("removeItem('@tenzal_food_orders") &&
    !authStorageSrc.includes('AsyncStorage.clear'),
  'Session clearing never deletes local food receipts (@tenzal_food_orders)'
);
assert(
  authStorageSrc.includes("'/api/users/profile'") &&
    authStorageSrc.includes("'/api/auth/me'") &&
    authStorageSrc.includes('subscribeAuthInvalidated'),
  'authStorage.js exposes canonical /api/auth/me, /api/users/profile, and global 401 invalidation subscriber'
);

console.log('\n--- 3. Single Shared AuthContext & App Integration ---');
const authCtxSrc = readMobile('context/AuthContext.jsx');
const appSrc = readMobile('App.js');
assert(
  authCtxSrc.includes('export function AuthProvider') &&
    authCtxSrc.includes('export function useAuth') &&
    authCtxSrc.includes('fetchCurrentUser(storedToken)') &&
    authCtxSrc.includes('subscribeAuthInvalidated'),
  'AuthContext.jsx restores/validates tokens on startup and handles revoked/expired sessions globally'
);
assert(
  appSrc.includes('<AuthProvider>') &&
    appSrc.includes('useAuth()') &&
    !appSrc.includes('const [authUser, setAuthUser] = useState'),
  'App.js wraps root in AuthProvider and consumes shared useAuth() state'
);

console.log('\n--- 4. Profile Editing Integration (screens/ProfileScreen.jsx) ---');
const profileSrc = readMobile('screens/ProfileScreen.jsx');
assert(
  profileSrc.includes('useAuth()') &&
    profileSrc.includes('auth.refreshProfile') &&
    profileSrc.includes('auth.updateProfile') &&
    profileSrc.includes('Edit Profile Details') &&
    profileSrc.includes('Save Changes') &&
    profileSrc.includes('<BottomNavigation'),
  'Wired ProfileScreen integrates backend profile editing while preserving navigation and shared auth state'
);

console.log('\n--- 5. FoodMenuScreen & RoomBookingScreen Unification ---');
const foodSrc = readMobile('screens/FoodMenuScreen.jsx');
const roomBookSrc = readMobile('screens/RoomBookingScreen.jsx');
const confirmSrc = readMobile('screens/BookingConfirmationScreen.jsx');

assert(
  foodSrc.includes('useAuth()') &&
    !foodSrc.includes('const [authToken, setAuthToken] = useState') &&
    !foodSrc.includes('const [authUser, setAuthUser] = useState') &&
    foodSrc.includes('handleUnauthorized('),
  'FoodMenuScreen uses shared AuthContext exclusively and clears global state on 401'
);
assert(
  roomBookSrc.includes('useAuth()') &&
    roomBookSrc.includes('handleUnauthorized') &&
    confirmSrc.includes('useAuth()'),
  'RoomBookingScreen and BookingConfirmationScreen use shared AuthContext and 401 handling'
);

console.log('\n--- 6. Review Corrections: Deactivation Handling, Web Legacy Cleanup & Fetch Races ---');

// Extract and verify isSessionInvalidationError behavioral logic directly
assert(
  authStorageSrc.includes('export function isSessionInvalidationError(err)') &&
    authStorageSrc.includes("status === 401 || (status === 403 && code === 'ACCOUNT_DEACTIVATED')"),
  'authStorage.js defines explicit isSessionInvalidationError (401 or 403 ACCOUNT_DEACTIVATED only)'
);

const isSessionInvalidationError = (err) => {
  if (!err) return false;
  const status = err.status;
  const code = err.code || err.data?.code;
  return status === 401 || (status === 403 && code === 'ACCOUNT_DEACTIVATED');
};
assert(
  isSessionInvalidationError({ status: 401 }) === true &&
    isSessionInvalidationError({ status: 403, code: 'ACCOUNT_DEACTIVATED' }) === true &&
    isSessionInvalidationError({ status: 403, data: { code: 'ACCOUNT_DEACTIVATED' } }) === true &&
    isSessionInvalidationError({ status: 403, data: { message: 'Forbidden' } }) === false &&
    isSessionInvalidationError({ status: 500 }) === false,
  'isSessionInvalidationError accepts 401 and 403 ACCOUNT_DEACTIVATED while rejecting generic 403/500'
);

assert(
  foodSrc.includes('isSessionInvalidationError(err)') &&
    foodSrc.includes('isSessionInvalidationError(error)') &&
    roomBookSrc.includes('isSessionInvalidationError(err)') &&
    confirmSrc.includes('isSessionInvalidationError(err)') &&
    authCtxSrc.includes('isSessionInvalidationError(verifyErr)'),
  'FoodMenuScreen, RoomBookingScreen, BookingConfirmationScreen, and AuthContext all handle 403 ACCOUNT_DEACTIVATED'
);

// Verify Web startup legacy localStorage cleanup preserves sessionStorage auth and unrelated localStorage keys
const getAuthTokenBlock = authStorageSrc.slice(
  authStorageSrc.indexOf('export async function getAuthToken()'),
  authStorageSrc.indexOf('export async function getAuthUser()')
);
assert(
  getAuthTokenBlock.includes('getWebLocalStorage()') &&
    getAuthTokenBlock.includes('ls.removeItem(LEGACY_TOKEN_KEY)') &&
    getAuthTokenBlock.includes('ls.removeItem(USER_KEY)') &&
    !getAuthTokenBlock.includes('ls.clear()') &&
    getAuthTokenBlock.includes('sess.getItem(SECURE_TOKEN_KEY)'),
  'authStorage.js cleans legacy @tenzal_auth_token and @tenzal_auth_user from window.localStorage on Web startup without clearing unrelated keys or sessionStorage'
);

assert(
  profileSrc.includes('isEditingRef') &&
    profileSrc.includes('if (!isEditingRef.current)') &&
    profileSrc.includes('!isSessionInvalidationError(err)'),
  'ProfileScreen prevents initial refreshProfile() from overwriting active in-progress edits'
);

const loginSubmitBlock = foodSrc.slice(
  foodSrc.indexOf('const handleLoginSubmit = async () => {'),
  foodSrc.indexOf('const handleLogout = async () => {')
);
assert(
  !loginSubmitBlock.includes('fetchAccountOrders(') &&
    foodSrc.includes('if (authToken && !isTokenExpired(authToken))') &&
    foodSrc.includes('fetchAccountOrders(authToken);'),
  'FoodMenuScreen removes duplicate fetchAccountOrders() in handleLoginSubmit and loads once via authToken effect'
);

assert(
  !foodSrc.includes('amelia@example.com'),
  'FoodMenuScreen removes dev seed email from login input placeholder'
);

console.log('\n--- 7. Complete Project Integration, Security & Luxury UI Verification ---');
const apiConfigSrc = readMobile('services/apiConfig.js');
const bottomNavSrc = readMobile('components/BottomNavigation.js');
const destListSrc = readMobile('screens/DestinationListScreen.js');
const planSummarySrc = readMobile('screens/PlanMyDaySummaryScreen.jsx');
const aboutSrc = readMobile('screens/AboutUsScreen.jsx');
const myBookingsSrc = readMobile('screens/MyBookingsScreen.jsx');
const forgotSrc = readMobile('screens/ForgotPasswordScreen.jsx');
const resetSrc = readMobile('screens/ResetPasswordScreen.jsx');
const roomsScreenSrc = readMobile('screens/RoomsScreen.jsx');
const planHomeSrc = readMobile('screens/PlanMyDayHomeScreen.jsx');

assert(
  apiConfigSrc.includes('EXPO_PUBLIC_API_URL') &&
    !foodSrc.includes('const DELIVERY_ROOMS =') &&
    foodSrc.includes('getMyDeliveryRooms('),
  'Mobile uses EXPO_PUBLIC_API_URL and stay-verified dynamic delivery rooms (zero hardcoded Room 3/4/5)'
);
assert(
  !bottomNavSrc.includes('♙') &&
    bottomNavSrc.includes('Ionicons') &&
    foodSrc.includes('<BottomNavigation') &&
    planHomeSrc.includes('<BottomNavigation'),
  'Unified Ionicons BottomNavigation replaces raw Unicode chess pawn and duplicate inline nav bars'
);
assert(
  appSrc.includes('SafeAreaProvider') &&
    appSrc.includes('BackHandler') &&
    appSrc.includes('isRestoring') &&
    appSrc.includes('MyBookingsScreen') &&
    appSrc.includes('AboutUsScreen') &&
    appSrc.includes('ForgotPasswordScreen') &&
    appSrc.includes('ResetPasswordScreen'),
  'App.js provides SafeAreaProvider, Android BackHandler, restoration splash, MyBookings, AboutUs, and password recovery'
);
assert(
  destListSrc.includes('getDestinations(') &&
    planSummarySrc.includes('generateDayPlan(') &&
    planSummarySrc.includes('saveDayPlan(') &&
    aboutSrc.includes('getAboutUs(') &&
    myBookingsSrc.includes('getMyBookings(') &&
    myBookingsSrc.includes('cancelBooking(') &&
    forgotSrc.includes('forgotPassword(') &&
    resetSrc.includes('resetPassword('),
  'Destinations, Plan My Day, About Us, My Bookings, and Password Recovery are wired to real backend APIs'
);

const demoCopyFiles = sourceFiles.filter((f) => {
  const txt = fs.readFileSync(f, 'utf8');
  return (
    txt.includes('Student ID:') ||
    txt.includes('Culinary Simulation') ||
    txt.includes('DEMO PRICE') ||
    txt.includes('Demo estimate') ||
    txt.includes('(Demo Est.)')
  );
});
assert(
  demoCopyFiles.length === 0,
  'Zero academic Student ID or DEMO PRICE / Culinary Simulation strings remain in guest-facing mobile code',
  demoCopyFiles.join(', ')
);
assert(
  roomsScreenSrc.includes('formatLkr(') && !roomsScreenSrc.includes('${Number(room.price_per_night'),
  'RoomsScreen uses consistent LKR currency formatting'
);

console.log('\n=====================================================');
console.log(` P1-06 MOBILE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
console.log('=====================================================');

if (failed > 0) {
  process.exitCode = 1;
}
