import React, { useState, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { ThemeProvider } from './context/ThemeContext';
import { PrivateRoute } from './components/auth/PrivateRoute';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { SuperAdminRoute } from './components/auth/SuperAdminRoute';
import { DashboardLayout } from './layouts/DashboardLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { PageLoadingFallback } from './components/common/PageLoadingFallback';
import { OfflineBanner } from './components/common/OfflineBanner';
import { CalendarEvent, QuoteData } from './types';

// Code-splitting via React.lazy: Tách các chunks độc lập tối ưu tốc độ tải
const LandingPage = lazy(() => import('./components/home/LandingPage').then(m => ({ default: m.LandingPage })));
const LoginPage = lazy(() => import('./components/auth/LoginPage').then(m => ({ default: m.LoginPage })));
const PublicBookingPage = lazy(() => import('./pages/PublicBookingPage').then(m => ({ default: m.PublicBookingPage })));
const PublicQuotePage = lazy(() => import('./pages/PublicQuotePage').then(m => ({ default: m.PublicQuotePage })));
const PhotographerDashboard = lazy(() => import('./components/dashboard/PhotographerDashboard').then(m => ({ default: m.PhotographerDashboard })));
const SettingsPage = lazy(() => import('./components/dashboard/SettingsPage').then(m => ({ default: m.SettingsPage })));
const GearsManagementPage = lazy(() => import('./components/dashboard/GearsManagementPage').then(m => ({ default: m.GearsManagementPage })));
const PackagesManagementPage = lazy(() => import('./components/dashboard/PackagesManagementPage').then(m => ({ default: m.PackagesManagementPage })));
const StudioSettingsPage = lazy(() => import('./components/dashboard/StudioSettingsPage').then(m => ({ default: m.StudioSettingsPage })));
const ClientsManagementPage = lazy(() => import('./components/clients/ClientsManagementPage').then(m => ({ default: m.ClientsManagementPage })));
const OnboardingPage = lazy(() => import('./components/auth/OnboardingPage').then(m => ({ default: m.OnboardingPage })));
const PayrollManagementPage = lazy(() => import('./components/dashboard/PayrollManagementPage').then(m => ({ default: m.PayrollManagementPage })));
const SuperAdminConsolePage = lazy(() => import('./components/dashboard/SuperAdminConsolePage').then(m => ({ default: m.SuperAdminConsolePage })));

export function App() {
  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);

  // Khi khách chốt cọc trên Quote Link, cập nhật trạng thái
  const handleQuoteStatusChange = (newStatus: QuoteData['status']) => {
    if (quote) {
      setQuote(prev => prev ? { ...prev, status: newStatus } : null);
    }
  };

  // Khi khách hàng gửi yêu cầu đặt lịch mới
  const handleNewBooking = (newBooking: any) => {
    const newEvent: CalendarEvent = {
      id: newBooking.id || `ev-${Date.now()}`,
      clientName: newBooking.client_name || newBooking.clientName,
      sessionType: newBooking.session_type || newBooking.sessionType || 'wedding',
      eventDate: newBooking.event_date || newBooking.eventDate,
      startTime: (newBooking.start_time || newBooking.startTime || '08:00').substring(0, 5),
      endTime: (newBooking.end_time || newBooking.endTime || '12:00').substring(0, 5),
      location: newBooking.location || 'Tại Studio',
      status: (newBooking.status as any) || 'lead',
      packagePrice: Number(newBooking.package_price || newBooking.packagePrice || 18000000),
      depositAmount: Number(newBooking.deposit_amount || newBooking.depositAmount || 5400000),
    };
    setCalendarEvents(prev => [newEvent, ...prev]);
  };

  return (
    <ThemeProvider>
      <AuthProvider>
        <WorkspaceProvider>
          <BrowserRouter>
            <OfflineBanner />
            <Suspense fallback={<PageLoadingFallback />}>
              <Routes>
          {/* ==================================================================== */}
          {/* 1. PUBLIC LAYOUT: KHÔNG CÓ MENU QUẢN TRỊ (Dành cho Khách Hàng & Public) */}
          {/* ==================================================================== */}
          <Route element={<PublicLayout />}>
            {/* Trang chủ: Tự động redirect về /dashboard nếu đã login, hoặc hiện Landing Page nếu chưa login */}
            <Route path="/" element={<LandingPage />} />

            {/* Trang đăng nhập / đăng ký */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/reset-password" element={<LoginPage />} />

            {/* Luồng Onboarding Khởi tạo vai trò (RBAC) */}
            <Route
              path="/onboarding"
              element={
                <PrivateRoute>
                  <OnboardingPage />
                </PrivateRoute>
              }
            />

            {/* Trang đặt lịch công khai cá nhân hóa của Thợ ảnh (Public Client Booking Link) */}
            <Route
              path="/book/:username"
              element={
                <PublicBookingPage
                  initialQuote={quote || undefined}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onBookingSubmit={handleNewBooking}
                />
              }
            />

            {/* Trang đặt lịch theo Mã định danh / Slug Studio (Multi-tenant Studio Booking Link) */}
            <Route
              path="/book/studio/:slug"
              element={
                <PublicBookingPage
                  initialQuote={quote || undefined}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onBookingSubmit={handleNewBooking}
                />
              }
            />

            <Route
              path="/studio/:slug"
              element={
                <PublicBookingPage
                  initialQuote={quote || undefined}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onBookingSubmit={handleNewBooking}
                />
              }
            />

            <Route
              path="/book/studio/:id"
              element={
                <PublicBookingPage
                  initialQuote={quote || undefined}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onBookingSubmit={handleNewBooking}
                />
              }
            />

            {/* Trang xem báo giá qua mã chia sẻ (Quote Link Token) */}
            <Route
              path="/quote/:token"
              element={
                <PublicQuotePage
                  initialQuote={quote || undefined}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onBookingSubmit={handleNewBooking}
                />
              }
            />

            {/* Thư báo giá mẫu demo */}
            <Route
              path="/quote"
              element={
                <PublicQuotePage
                  initialQuote={quote || undefined}
                  onQuoteStatusChange={handleQuoteStatusChange}
                  onBookingSubmit={handleNewBooking}
                />
              }
            />
          </Route>

          {/* ==================================================================== */}
          {/* 2. DASHBOARD LAYOUT: CÓ MENU QUẢN TRỊ & BẢO VỆ BỞI PRIVATE ROUTE       */}
          {/* ==================================================================== */}
          <Route
            element={
              <PrivateRoute>
                <DashboardLayout />
              </PrivateRoute>
            }
          >
            {/* Trang Lịch Chụp / Dashboard Chính */}
            <Route
              path="/dashboard"
              element={
                <PhotographerDashboard
                  events={calendarEvents}
                  onViewQuote={() => {
                    window.open('/quote', '_blank');
                  }}
                />
              }
            />

            {/* Trang Quản Lý Hồ Sơ Khách Hàng (Client CRM & LTV) */}
            <Route path="/dashboard/clients" element={<ClientsManagementPage />} />

            {/* Trang Quản Lý Thiết Bị Studio (Khóa cứng với Freelancer - Strict RBAC) */}
            <Route
              path="/dashboard/gears"
              element={
                <ProtectedRoute disallowFreelancer={true} redirectTo="/dashboard">
                  <GearsManagementPage />
                </ProtectedRoute>
              }
            />

            {/* Trang Quản Lý Gói Dịch Vụ & Bảng Giá (Khóa cứng với Freelancer - Strict RBAC) */}
            <Route
              path="/dashboard/packages"
              element={
                <ProtectedRoute disallowFreelancer={true} redirectTo="/dashboard">
                  <PackagesManagementPage />
                </ProtectedRoute>
              }
            />

            {/* Trang Cài Đặt Hồ Sơ & Tài Khoản Ngân Hàng */}
            <Route path="/dashboard/settings" element={<SettingsPage />} />
            <Route path="/dashboard/settings/profile" element={<SettingsPage />} />

            {/* Trang Quản Trị Dành Riêng Cho Studio Admin (Khóa cứng với Freelancer - Strict RBAC) */}
            <Route
              path="/dashboard/studio-settings"
              element={
                <ProtectedRoute disallowFreelancer={true} redirectTo="/dashboard">
                  <StudioSettingsPage />
                </ProtectedRoute>
              }
            />

            {/* Trang Quản Lý Bảng Lương & Thù Lao Ê-kíp (Khóa cứng với Freelancer - Strict RBAC) */}
            <Route
              path="/dashboard/payroll"
              element={
                <ProtectedRoute disallowFreelancer={true} redirectTo="/dashboard">
                  <PayrollManagementPage />
                </ProtectedRoute>
              }
            />

            {/* Trung Tâm Quản Trị Hệ Thống Dành Cho Super Admin (Được bảo vệ bởi SuperAdminRoute) */}
            <Route
              path="/dashboard/super-admin"
              element={
                <SuperAdminRoute>
                  <SuperAdminConsolePage />
                </SuperAdminRoute>
              }
            />
          </Route>

          {/* ==================================================================== */}
          {/* 3. ALIAS & FALLBACK ROUTES                                           */}
          {/* ==================================================================== */}
          <Route path="/packages" element={<Navigate to="/dashboard/packages" replace />} />
          <Route path="/clients" element={<Navigate to="/dashboard/clients" replace />} />
          <Route path="/settings" element={<Navigate to="/dashboard/settings" replace />} />
          <Route path="/gears" element={<Navigate to="/dashboard/gears" replace />} />
          <Route path="/studio-settings" element={<Navigate to="/dashboard/studio-settings" replace />} />
          <Route path="/payroll" element={<Navigate to="/dashboard/payroll" replace />} />
          <Route path="/super-admin" element={<Navigate to="/dashboard/super-admin" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </WorkspaceProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
