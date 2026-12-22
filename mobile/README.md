# TENZAL Luxury Resort — Guest Mobile Application

React Native (Expo SDK 54) guest mobile application for TENZAL Luxury Resort (Haputale, Sri Lanka).

---

## Key Features & Screens

- **Authentication & Recovery:** Login (`LoginScreen.jsx`), Registration (`RegisterScreen.jsx`), Forgot Password (`ForgotPasswordScreen.jsx`), Reset Password (`ResetPasswordScreen.jsx`), session restoration splash, native `expo-secure-store` token persistence (with `sessionStorage` fallback on web), and automatic token revocation handling.
- **Home & Resort Discovery:** Live resort showcase (`HomeScreen.jsx`), Rooms & Suites browsing (`RoomsScreen.jsx`, `RoomDetailsScreen.jsx`), About TENZAL live API screen (`AboutUsScreen.jsx`), and live Haputale Destinations (`DestinationListScreen.js`, `DestinationDetailsScreen.js`).
- **Room Booking & Guest Booking History:** Date/guest validation and real booking submission (`RoomBookingScreen.jsx`, `BookingConfirmationScreen.jsx`), plus guest reservation management with cancellation support (`MyBookingsScreen.jsx`).
- **Stay-Verified In-Room Dining (`FoodMenuScreen.jsx`):** Live categories, daily specials, cart management, stay-verified delivery rooms loaded from `GET /api/food/my-delivery-rooms`, LKR pricing, real order checkout, and order tracking/history.
- **Plan My Day Wizard (`PlanMyDay*` + `SavedPlansScreen.jsx`):** Stateful 5-step wizard (Time → Budget in LKR → Interests → Travel Mode → Travellers) wired to `POST /api/plans/generate`, Google Maps waypoint route preview, and authenticated saved plans CRUD (`/api/plans`).
- **Profile & Settings (`ProfileScreen.jsx`):** Live profile viewing & editing (including safe empty `date_of_birth` handling), in-app Change Password modal, quick links to My Bookings, Saved Plans, and About TENZAL.
- **Unified Navigation:** Single shared `components/BottomNavigation.js` tab bar with `@expo/vector-icons` (`Ionicons`) and Android hardware `BackHandler` history stack in `App.js`.

---

## Environment Configuration (`EXPO_PUBLIC_API_URL`)

Copy `.env.example` to `.env` inside `mobile/`:

```bash
cd mobile
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` (no trailing slash) according to your runtime target:

| Target Environment | Recommended `EXPO_PUBLIC_API_URL` |
| :--- | :--- |
| **Android Emulator (AVD)** | `http://10.0.2.2:5000` |
| **iOS Simulator / Expo Web** | `http://localhost:5000` |
| **Physical Phone (same Wi-Fi)** | `http://<YOUR_MACHINE_LAN_IP>:5000` |
| **Staging / Production** | `https://api.your-resort-domain.com` (HTTPS required in production builds) |

> In production builds (`__DEV__ === false`), `services/apiConfig.js` refuses to fall back to `localhost` or `10.0.2.2` and raises an explicit configuration error if `EXPO_PUBLIC_API_URL` is missing.

---

## Local Development & Verification Commands

```bash
cd mobile
npm ci

# Start Expo dev server
npm start

# Launch web preview
npm run web

# Run static & API integration verification suite
node tests/verifyPhase1Mobile.mjs

# Verify production web bundle compilation
EXPO_PUBLIC_API_URL=https://api.tenzal.example.com npx expo export --platform web
```

---

## Architecture Notes & Remaining Limitations

- **Navigation Strategy:** `App.js` uses an incremental history-stack navigator with Android hardware `BackHandler` integration and unified `BottomNavigation` rather than a breaking rewrite to React Navigation/Expo Router; universal deep-link routing (`tenzal://reset-password?token=...`) can be layered on once native EAS builds are configured.
- **Device Testing:** Automated verification covers static integration tests and Expo web bundle exports. Physical iOS and Android device QA (including native SecureStore keystore behavior and EAS production builds) must be executed before store submission.
