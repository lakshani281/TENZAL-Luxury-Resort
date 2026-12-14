/**
 * Phase 1 Web Admin Verification Suite (P1-05)
 *
 * Verifies:
 *   1. Completed pages wired in App.jsx (CustomersPage, StaffRolesPage, ResortContentPage, SettingsPage)
 *   2. Admin-only route enforcement (admin allowed; staff blocked with Access Restricted)
 *   3. Sidebar role-based link filtering (admin vs staff)
 *   4. SettingsPage tab scoping (Resort Profile visible for admin, hidden for staff)
 *   5. OverviewPage KPI field mapping matches real backend stats contract
 *   6. RoomsPage availability uses is_available + conflicting_bookings/reason
 *   7. aboutApi.js uses /about/manage for editorial management
 *   8. LoginPage & StaffRolesPage contain zero hardcoded credentials or demo login buttons
 */

import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';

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

async function run() {
  console.log('====================================================');
  console.log(' TENZAL Web Admin - Phase 1 Verification Suite (P1-05)');
  console.log('====================================================');

  const vite = await createServer({
    root: path.resolve(import.meta.dirname, '..'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });

  try {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };

    const { default: AuthContext } = await vite.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await vite.ssrLoadModule('/src/components/common/Toast.jsx');
    const { default: ProtectedRoute } = await vite.ssrLoadModule('/src/components/common/ProtectedRoute.jsx');
    const { default: Sidebar } = await vite.ssrLoadModule('/src/components/layout/Sidebar.jsx');
    const { default: LoginPage } = await vite.ssrLoadModule('/src/pages/LoginPage.jsx');
    const { default: CustomersPage } = await vite.ssrLoadModule('/src/pages/CustomersPage.jsx');
    const { default: StaffRolesPage } = await vite.ssrLoadModule('/src/pages/StaffRolesPage.jsx');
    const { default: ResortContentPage } = await vite.ssrLoadModule('/src/pages/ResortContentPage.jsx');
    const { default: SettingsPage } = await vite.ssrLoadModule('/src/pages/SettingsPage.jsx');

    const adminAuth = {
      user: { id: 1, name: 'Nadeesha Perera', role: 'admin', email: 'admin@tenzal.com' },
      token: 'admin-tok',
      isAuthenticated: true,
      isLoading: false,
      login: async () => ({}),
      logout: async () => {},
      updateProfile: async () => ({}),
    };

    const staffAuth = {
      user: { id: 2, name: 'Kasun Silva', role: 'staff', email: 'kasun@tenzal.com' },
      token: 'staff-tok',
      isAuthenticated: true,
      isLoading: false,
      login: async () => ({}),
      logout: async () => {},
      updateProfile: async () => ({}),
    };

    function render(authVal, initialPath, element) {
      return renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          { value: authVal },
          React.createElement(
            ToastProvider,
            null,
            React.createElement(MemoryRouter, { initialEntries: [initialPath] }, element)
          )
        )
      );
    }

    console.log('\n--- 1. Sidebar Role Filtering ---');
    const adminSidebar = render(adminAuth, '/', React.createElement(Sidebar));
    assert(
      adminSidebar.includes('Customers') &&
        adminSidebar.includes('Staff &amp; Roles') &&
        adminSidebar.includes('Resort Content') &&
        adminSidebar.includes('Settings'),
      'Admin sidebar displays Customers, Staff & Roles, Resort Content, and Settings'
    );

    const staffSidebar = render(staffAuth, '/', React.createElement(Sidebar));
    assert(
      !staffSidebar.includes('/customers') &&
        !staffSidebar.includes('/staff-roles') &&
        !staffSidebar.includes('/resort-content') &&
        staffSidebar.includes('/settings') &&
        staffSidebar.includes('/rooms') &&
        staffSidebar.includes('/bookings') &&
        staffSidebar.includes('/food-orders'),
      'Staff sidebar hides admin-only routes while keeping operational routes and Settings'
    );

    console.log('\n--- 2. Admin-Only Route Guards ---');
    for (const [label, Comp, routePath] of [
      ['CustomersPage', CustomersPage, '/customers'],
      ['StaffRolesPage', StaffRolesPage, '/staff-roles'],
      ['ResortContentPage', ResortContentPage, '/resort-content'],
    ]) {
      const staffBlocked = render(
        staffAuth,
        routePath,
        React.createElement(ProtectedRoute, { allowedRoles: ['admin'] }, React.createElement(Comp))
      );
      assert(
        staffBlocked.includes('Access Restricted'),
        `Staff is blocked from direct navigation to ${routePath} (${label})`
      );

      const adminAllowed = render(
        adminAuth,
        routePath,
        React.createElement(ProtectedRoute, { allowedRoles: ['admin'] }, React.createElement(Comp))
      );
      assert(
        !adminAllowed.includes('Access Restricted'),
        `Admin renders ${routePath} (${label}) without restriction`
      );
    }

    console.log('\n--- 3. Settings Page Role Scoping ---');
    const adminSettings = render(adminAuth, '/settings', React.createElement(SettingsPage));
    const staffSettings = render(staffAuth, '/settings', React.createElement(SettingsPage));
    assert(adminSettings.includes('Resort Profile'), 'Admin sees Resort Profile tab in Settings');
    assert(!staffSettings.includes('Resort Profile'), 'Staff does not see admin-only Resort Profile tab in Settings');
    assert(staffSettings.includes('My Account') && staffSettings.includes('Change Password'), 'Staff sees My Account and Change Password tabs');

    console.log('\n--- 4. Login & Staff Credentials Security ---');
    const loginHtml = render(
      { user: null, token: null, isAuthenticated: false, isLoading: false, login: async () => ({}) },
      '/login',
      React.createElement(LoginPage)
    );
    assert(
      !loginHtml.includes('Password123!') &&
        !loginHtml.includes('admin@tenzal.com') &&
        !loginHtml.includes('Prototype Access') &&
        !loginHtml.includes('Demo Presets'),
      'Rendered LoginPage exposes zero hardcoded credentials or demo preset buttons'
    );

    const srcRoot = path.resolve(import.meta.dirname, '..', 'src');
    const loginSrc = fs.readFileSync(path.join(srcRoot, 'pages', 'LoginPage.jsx'), 'utf8');
    const staffSrc = fs.readFileSync(path.join(srcRoot, 'pages', 'StaffRolesPage.jsx'), 'utf8');
    assert(
      !loginSrc.includes('Password123!') && !loginSrc.includes('admin@tenzal.com'),
      'LoginPage.jsx source contains zero hardcoded passwords or admin emails'
    );
    assert(
      !staffSrc.includes('Password123!'),
      'StaffRolesPage.jsx source contains zero hardcoded default Password123!'
    );

    console.log('\n--- 5. API Contract & Route Integration Checks ---');
    const appSrc = fs.readFileSync(path.join(srcRoot, 'App.jsx'), 'utf8');
    const overviewSrc = fs.readFileSync(path.join(srcRoot, 'pages', 'OverviewPage.jsx'), 'utf8');
    const roomsSrc = fs.readFileSync(path.join(srcRoot, 'pages', 'RoomsPage.jsx'), 'utf8');
    const aboutApiSrc = fs.readFileSync(path.join(srcRoot, 'api', 'aboutApi.js'), 'utf8');
    const resortContentSrc = fs.readFileSync(path.join(srcRoot, 'pages', 'ResortContentPage.jsx'), 'utf8');

    assert(
      appSrc.includes('<CustomersPage />') &&
        appSrc.includes('<StaffRolesPage />') &&
        appSrc.includes('<ResortContentPage />') &&
        appSrc.includes('<SettingsPage />'),
      'App.jsx wires CustomersPage, StaffRolesPage, ResortContentPage, and SettingsPage'
    );
    assert(
      overviewSrc.includes('roomStats.total_rooms') &&
        overviewSrc.includes('roomStats.active_rooms') &&
        overviewSrc.includes('bookingStats.total_bookings') &&
        overviewSrc.includes('bookingStats.confirmed_bookings') &&
        overviewSrc.includes('bookingStats.pending_bookings'),
      'OverviewPage maps all KPI cards to actual backend response fields'
    );
    assert(
      roomsSrc.includes('availResult.is_available') && !roomsSrc.includes('availResult.available'),
      'RoomsPage checks availResult.is_available (not outdated availResult.available)'
    );
    assert(
      aboutApiSrc.includes("'/about/manage'") && resortContentSrc.includes('getManageAboutContent'),
      'aboutApi.js and ResortContentPage use GET /api/about/manage'
    );

    console.log('\n--- 6. Review Corrections: Deactivation Session Handling, CSV Hardening & Staff Policy ---');

    // Runtime verification of Axios response interceptor in src/api/client.js
    const dispatchedEvents = [];
    const mockWindow = {
      location: { pathname: '/bookings', href: '/bookings' },
      dispatchEvent: (ev) => dispatchedEvents.push(ev?.type || String(ev)),
    };
    const prevWindow = globalThis.window;
    globalThis.window = mockWindow;

    try {
      const { default: apiClient } = await vite.ssrLoadModule('/src/api/client.js');
      const rejectedHandler = apiClient.interceptors.response.handlers[0].rejected;

      // Case A: 403 ACCOUNT_DEACTIVATED must clear localStorage, emit tenzal:auth-expired, and redirect to /login?deactivated=true
      localStorage.setItem('tenzal_token', 'active-jwt');
      localStorage.setItem('tenzal_user', JSON.stringify({ id: 2, role: 'staff' }));
      dispatchedEvents.length = 0;
      mockWindow.location = { pathname: '/bookings', href: '/bookings' };

      await rejectedHandler({
        config: { url: '/bookings' },
        response: { status: 403, data: { code: 'ACCOUNT_DEACTIVATED', message: 'Account deactivated.' } },
      }).catch(() => {});

      assert(
        localStorage.getItem('tenzal_token') === null &&
          localStorage.getItem('tenzal_user') === null &&
          dispatchedEvents.includes('tenzal:auth-expired') &&
          mockWindow.location.href === '/login?deactivated=true',
        'client.js clears session, emits tenzal:auth-expired, and redirects to /login?deactivated=true on 403 ACCOUNT_DEACTIVATED'
      );

      // Case B: Generic 403 Forbidden (role denied) must NOT clear session or redirect
      localStorage.setItem('tenzal_token', 'staff-jwt');
      localStorage.setItem('tenzal_user', JSON.stringify({ id: 2, role: 'staff' }));
      dispatchedEvents.length = 0;
      mockWindow.location = { pathname: '/rooms', href: '/rooms' };

      await rejectedHandler({
        config: { url: '/users' },
        response: { status: 403, data: { message: 'Forbidden. Admin required.' } },
      }).catch(() => {});

      assert(
        localStorage.getItem('tenzal_token') === 'staff-jwt' &&
          dispatchedEvents.length === 0 &&
          mockWindow.location.href === '/rooms',
        'client.js preserves session on generic 403 Forbidden (non-ACCOUNT_DEACTIVATED)'
      );

      // Case C: 403 ACCOUNT_DEACTIVATED on /auth/login must NOT trigger redirect loop
      localStorage.setItem('tenzal_token', 'keep-none');
      dispatchedEvents.length = 0;
      mockWindow.location = { pathname: '/login', href: '/login' };

      await rejectedHandler({
        config: { url: '/auth/login' },
        response: { status: 403, data: { code: 'ACCOUNT_DEACTIVATED', message: 'Account deactivated.' } },
      }).catch(() => {});

      assert(
        dispatchedEvents.length === 0 && mockWindow.location.href === '/login',
        'client.js does not redirect when /auth/login itself returns 403 ACCOUNT_DEACTIVATED'
      );
    } finally {
      globalThis.window = prevWindow;
    }

    const deactivatedLoginHtml = render(
      { user: null, token: null, isAuthenticated: false, isLoading: false, login: async () => ({}) },
      '/login?deactivated=true',
      React.createElement(LoginPage)
    );
    assert(
      deactivatedLoginHtml.includes('Your account has been deactivated'),
      'LoginPage displays dedicated notice when redirected with ?deactivated=true'
    );

    const customersSrc = fs.readFileSync(path.join(srcRoot, 'pages', 'CustomersPage.jsx'), 'utf8');
    assert(
      !customersSrc.includes('Haputale / Colombo') &&
        customersSrc.includes("selectedCustomer.address || 'Not provided'"),
      'CustomersPage removes hardcoded Haputale / Colombo fallback and displays Not provided'
    );
    assert(
      customersSrc.includes('escapeCsvCell') &&
        customersSrc.includes('/^[=+\\-@\\t\\r]/') &&
        customersSrc.includes('.replace(/"/g, \'""\')'),
      'CustomersPage CSV export neutralizes spreadsheet formula injection and escapes double quotes'
    );
    assert(
      staffSrc.includes('/[A-Z]/.test(addForm.password)') && staffSrc.includes('/[0-9]/.test(addForm.password)'),
      'StaffRolesPage validates uppercase and numeric password policy consistent with backend'
    );
  } finally {
    await vite.close();
  }

  console.log('\n====================================================');
  console.log(` P1-05 WEB ADMIN SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================');
  if (failed > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error('Fatal P1-05 test error:', err);
  process.exit(1);
});
