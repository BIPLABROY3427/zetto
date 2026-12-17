import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";

// Public & Auth
const Splash = lazy(() => import("./pages/Splash"));
const Login = lazy(() => import("./pages/auth/Login"));
const Signup = lazy(() => import("./pages/auth/Signup"));
const ForgetPw = lazy(() => import("./pages/auth/Forget"));
const AuthOtp = lazy(() => import("./pages/auth/AuthOtp"));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));

// Wallet, Profile & Settings
const HomeDashboard = lazy(() => import("./pages/wallet/HomeDashboard"));
const Transactions = lazy(() => import("./pages/wallet/Transactions"));
const TransactionDetails = lazy(() => import("./pages/wallet/TransactionDetails"));
const DepositQr = lazy(() => import("./pages/wallet/DepositQr"));
const UsdtDeposit = lazy(() => import("./pages/wallet/UsdtDeposit"));
const PayinPage = lazy(() => import("./pages/wallet/PayinPage"));
const PayinReceipt = lazy(() => import("./pages/wallet/PayinReceipt"));
const PayoutPage = lazy(() => import("./pages/wallet/PayoutPage"));
const ConfirmPayout = lazy(() => import("./pages/wallet/ConfirmPayout"));
const ProfilePage = lazy(() => import("./pages/profile/ProfilePage"));
const BankAccounts = lazy(() => import("./pages/profile/BankAccounts"));
const SettingsSecurity = lazy(() => import("./pages/profile/SettingsSecurity"));
const NotificationsPage = lazy(() => import("./pages/profile/NotificationsPage"));
const PersonalInfo = lazy(() => import("./pages/profile/PersonalInfo"));
const UpiDetails = lazy(() => import("./pages/profile/UpiDetails"));

// Admin Console (Dedicated App Admin Login & Dashboard)
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));

const SupportPlaceholder = () => (
  <div style={{ padding: "2rem" }}>
    <h2>Support &amp; Priority Chat</h2>
  </div>
);

const LoadingScreen = () => (
  <div
    style={{ display: "flex", justifyContent: "center", height: "100dvh", alignItems: "center", background: "#f7f7fb", color: "#4f40e8", fontWeight: 600, }}>
    Loading...
  </div>
);

const ProtectedRoute = () => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <Outlet />;
};

const AdminConsoleRoute = () => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }
  return user.role === "admin" || user.role === "superadmin" ? (
    <Outlet />
  ) : (
    <Navigate to="/dashboard" replace />
  );
};

const App = () => {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<Splash />} />

          {/* User Auth */}
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forget" element={<ForgetPw />} />
          <Route path="/auth-otp" element={<AuthOtp />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* App Admin Console */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route element={<AdminConsoleRoute />}>
            <Route path="/admin/dashboard" element={<AdminDashboard section="overview" />} />
            <Route path="/admin/pricing" element={<AdminDashboard section="pricing" />} />
            <Route path="/admin/deposits" element={<AdminDashboard section="deposits" />} />
            <Route path="/admin/payouts" element={<AdminDashboard section="payouts" />} />
            <Route path="/admin/notifications" element={<AdminDashboard section="notifications" />} />
            <Route path="/admin/users" element={<AdminDashboard section="users" />} />
            <Route path="/admin/users/:userId" element={<AdminDashboard section="users" />} />
            <Route
              path="/admin/frozen-balances"
              element={<Navigate to="/admin/users?filter=frozen" replace />}
            />
            <Route path="/admin/rate-history" element={<AdminDashboard section="history" />} />
          </Route>

          {/* Protected User Wallet Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<Outlet />}>
              <Route index element={<HomeDashboard />} />

              {/* Profile & Settings */}
              <Route path="profile" element={<ProfilePage />} />
              <Route path="account-settings" element={<ProfilePage />} />
              <Route path="personal-info" element={<PersonalInfo />} />
              <Route path="bank-accounts" element={<BankAccounts />} />
              <Route path="upi-details" element={<UpiDetails />} />
              <Route path="settings" element={<SettingsSecurity />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="change-password" element={<ResetPassword />} />
              <Route path="tickets" element={<SupportPlaceholder />} />

              {/* Payin, USDT & Payouts */}
              <Route path="deposit" element={<DepositQr />} />
              <Route path="payin" element={<PayinPage />} />
              <Route path="payin-receipt" element={<PayinReceipt />} />
              <Route path="usdt-deposit" element={<UsdtDeposit />} />
              <Route path="payout" element={<PayoutPage />} />
              <Route path="payout/:id/confirm" element={<ConfirmPayout />} />

              {/* Transactions */}
              <Route path="transactions" element={<Transactions navTab="transactions" />} />
              <Route path="transactions/:id" element={<TransactionDetails />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
