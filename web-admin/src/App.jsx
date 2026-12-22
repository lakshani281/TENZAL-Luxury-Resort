import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/layout/Layout';
import { ToastProvider } from './components/common/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/common/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import OverviewPage from './pages/OverviewPage';
import RoomsPage from './pages/RoomsPage';
import BookingsPage from './pages/BookingsPage';
import FoodMenuPage from './pages/FoodMenuPage';
import FoodOrdersPage from './pages/FoodOrdersPage';
import DestinationsPage from './pages/DestinationsPage';
import CustomersPage from './pages/CustomersPage';
import StaffRolesPage from './pages/StaffRolesPage';
import ResortContentPage from './pages/ResortContentPage';
import SettingsPage from './pages/SettingsPage';
import PlaceholderPage from './pages/PlaceholderPage';

function PublicLoginRoute() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/';
  const isStaff = ['admin', 'staff'].includes(String(user?.role || '').toLowerCase());

  // Only show full-page spinner during initial session hydration, NEVER during form submit
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f8f6]">
        <div className="w-10 h-10 rounded-2xl border-2 border-[#275965]/20 border-t-[#275965] animate-spin" />
      </div>
    );
  }

  if (isAuthenticated && isStaff) {
    return <Navigate to={from} replace />;
  }

  return <LoginPage />;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            {/* Public Auth & Password Recovery Routes */}
            <Route path="/login" element={<PublicLoginRoute />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Protected Admin & Staff Routes */}
            <Route
              path="/*"
              element={
                <ProtectedRoute allowedRoles={['admin', 'staff']}>
                  <Layout>
                    <Routes>
                      <Route path="/" element={<OverviewPage />} />
                      <Route path="/overview" element={<Navigate to="/" replace />} />

                      <Route path="/rooms" element={<RoomsPage />} />
                      <Route path="/bookings" element={<BookingsPage />} />
                      <Route path="/food-menu" element={<FoodMenuPage />} />
                      <Route path="/food-orders" element={<FoodOrdersPage />} />
                      <Route path="/destinations" element={<DestinationsPage />} />

                      <Route
                        path="/gallery"
                        element={
                          <PlaceholderPage
                            title="Gallery Management"
                            subtitle="Requires cloud object storage integration (e.g., S3 / Cloudinary) — planned external integration."
                          />
                        }
                      />
                      <Route
                        path="/plan-my-day"
                        element={
                          <PlaceholderPage
                            title="Plan My Day Data"
                            subtitle="Itineraries are generated dynamically from live Destinations and Food Menu records."
                          />
                        }
                      />
                      <Route
                        path="/resort-content"
                        element={
                          <ProtectedRoute allowedRoles={['admin']}>
                            <ResortContentPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/inquiries"
                        element={
                          <PlaceholderPage
                            title="Customer Inquiries"
                            subtitle="Dedicated inquiry ticketing backend is not yet provisioned; manage direct guest bookings in Bookings."
                          />
                        }
                      />
                      <Route
                        path="/customers"
                        element={
                          <ProtectedRoute allowedRoles={['admin']}>
                            <CustomersPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/staff-roles"
                        element={
                          <ProtectedRoute allowedRoles={['admin']}>
                            <StaffRolesPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="/settings" element={<SettingsPage />} />

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Layout>
                </ProtectedRoute>
              }
            />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
