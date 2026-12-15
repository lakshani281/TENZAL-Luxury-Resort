# TENZAL Luxury Resort - Customer Mobile Module
## User Management + About Us | Student ID: 22CIS0274

This directory contains the 4 assigned customer-facing mobile screens and API client for Student 22CIS0274:

### Screens Implemented:
1. `src/screens/RegisterScreen.jsx` - Customer registration with full validation and immediate session token issuance.
2. `src/screens/LoginScreen.jsx` - Customer login with secure credential verification and error handling.
3. `src/screens/ProfileScreen.jsx` - View and update personal customer dossier (phone, country, address).
4. `src/screens/AboutUsScreen.jsx` - Live resort story, brand history, and luxury highlights connected to the backend API (`GET /api/about`).

### API Integration:
- `src/api/mobileAuthApi.js` - Native fetch client supporting token-based Bearer authentication, Android emulator IP bridging (`10.0.2.2:5000`), and centralized error formatting.
