import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";

// Temporary layout wrapper stub — replace with: import { TabsProvider } from './context/TabsContext';
const TabsProvider = ({ children }) => children;

// Temporary lazy page helper — replace each entry with: lazy(() => import("./path/to/Component"))
const lazyPage = (title, isLayout = false) =>
  lazy(() =>
    Promise.resolve({
      default: function PlaceholderPage({ initialType }) {
        return isLayout ? (
          <Outlet />
        ) : (
          <div style={{ padding: "2rem" }}>
            <h2>{title}</h2>
            {initialType && <p>Type: {initialType}</p>}
          </div>
        );
      },
    })
  );

// Public & Auth
const Splash = lazy(() => import("./pages/Splash"));
const Login = lazy(() => import("./pages/auth/Login"));
const Signup = lazy(() => import("./pages/auth/Signup"));
const ForgetPw = lazy(() => import("./pages/auth/Forget"));
const AuthOtp = lazy(() => import("./pages/auth/AuthOtp"));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));

// Dashboard Layout & Merchant Pages
const DashboardLayout = lazyPage("Dashboard Layout", true);
const HomeDashboard = lazy(() => import("./pages/wallet/HomeDashboard"));
const Transactions = lazy(() => import("./pages/wallet/Transactions"));
const TransactionDetails = lazy(() => import("./pages/wallet/TransactionDetails"));
const DepositQr = lazy(() => import("./pages/wallet/DepositQr"));
const UsdtDeposit = lazy(() => import("./pages/wallet/UsdtDeposit"));
const PayinReceipt = lazy(() => import("./pages/wallet/PayinReceipt"));
const PayoutPage = lazy(() => import("./pages/wallet/PayoutPage"));
const ConfirmPayout = lazy(() => import("./pages/wallet/ConfirmPayout"));
const ProfilePage = lazy(() => import("./pages/profile/ProfilePage"));
const BankAccounts = lazy(() => import("./pages/profile/BankAccounts"));
const SettingsSecurity = lazy(() => import("./pages/profile/SettingsSecurity"));
const NotificationsPage = lazy(() => import("./pages/profile/NotificationsPage"));
const PersonalInfo = lazy(() => import("./pages/profile/PersonalInfo"));
const UpiDetails = lazy(() => import("./pages/profile/UpiDetails"));
const Tickets = lazyPage("Support & Priority Chat");
const ApiDocumentation = lazyPage("API Documentation");

// Admin Console (Dedicated App Admin Login & Dashboard)
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));

// Admin / Superadmin Pages (Legacy placeholders)
const UserManagement = lazyPage("User Management");
const UserProfileDetails = lazyPage("User Profile Details");
const RolesAndPermissions = lazyPage("Roles & Permissions");
const SuperAdminOverview = lazyPage("Super Admin Overview");
const SystemTransactions = lazyPage("System Transactions");
const SystemBalances = lazyPage("System Balances");

const LoadingScreen = () => (
  <div
    style={{
      display: "flex",
      justifyContent: "center",
      height: "100dvh",
      alignItems: "center",
      background: "#f7f7fb",
      color: "#4f40e8",
      fontWeight: 600,
    }}
  >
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

const AdminRoute = () => {
  const { user, loading } = useAuth();

  if (loading) return <LoadingScreen />;

  return user?.role === "admin" || user?.role === "superadmin" ? (
    <Outlet />
  ) : (
    <Navigate to="/dashboard" replace />
  );
};

const PermissionRoute = ({ moduleName }) => {
  const { user, loading } = useAuth();

  if (loading) return null;

  if (user?.role === "superadmin" || user?.role === "user") {
    return <Outlet />;
  }

  if (user?.role === "admin") {
    if (!moduleName || !user?.permissions) return <Outlet />;
    if (user.permissions[moduleName]?.view === true) {
      return <Outlet />;
    }
  }

  return <Navigate to="/login" replace />;
};

const App = () => {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          {/* ================= PUBLIC PATH ================= */}
          <Route path="/" element={<Splash />} />

          {/* ================= USER AUTH ================= */}
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forget" element={<ForgetPw />} />
          <Route path="/auth-otp" element={<AuthOtp />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* ================= APP ADMIN CONSOLE ================= */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route element={<AdminConsoleRoute />}>
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
          </Route>

          {/* ================= PROTECTED ROUTES ================= */}
          <Route element={<ProtectedRoute />}>
            <Route
              path="/dashboard"
              element={
                <TabsProvider>
                  <DashboardLayout />
                </TabsProvider>
              }
            >
              <Route element={<PermissionRoute moduleName="Dashboard Overview" />}>
                <Route index element={<HomeDashboard />} />
              </Route>

              <Route element={<PermissionRoute moduleName="Developer Settings" />}>
                <Route path="account-settings" element={<ProfilePage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="personal-info" element={<PersonalInfo />} />
                <Route path="bank-accounts" element={<BankAccounts />} />
                <Route path="upi-details" element={<UpiDetails />} />
                <Route path="settings" element={<SettingsSecurity />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="change-password" element={<ResetPassword />} />
              </Route>

              <Route element={<PermissionRoute moduleName="Payin Management" />}>
                <Route path="payin" element={<Transactions />} />
                <Route path="payin-receipt" element={<PayinReceipt />} />
                <Route path="deposit" element={<DepositQr />} />
                <Route path="usdt-deposit" element={<UsdtDeposit />} />
                <Route path="usdt" element={<UsdtDeposit />} />
              </Route>

              <Route element={<PermissionRoute moduleName="Payout Management" />}>
                <Route path="payout" element={<PayoutPage />} />
                <Route path="payout/:id/confirm" element={<ConfirmPayout />} />
              </Route>

              <Route element={<PermissionRoute moduleName="Transaction History" />}>
                <Route path="transactions" element={<Transactions navTab="transactions" />} />
                <Route path="transactions/:id" element={<TransactionDetails />} />
                <Route path="history" element={<Transactions navTab="history" />} />
                <Route path="daily-summary" element={<Transactions navTab="history" />} />
              </Route>

              <Route element={<PermissionRoute moduleName="Support Tickets" />}>
                <Route path="tickets" element={<Tickets />} />
              </Route>

              <Route path="api-docs" element={<ApiDocumentation />} />

              {/* ADMIN / SUPERADMIN ROUTES */}
              <Route element={<AdminRoute />}>
                <Route element={<PermissionRoute moduleName="User Management" />}>
                  <Route path="users" element={<UserManagement />} />
                  <Route path="users/:id" element={<UserProfileDetails />} />
                </Route>
                <Route path="roles-permissions" element={<RolesAndPermissions />} />
                <Route element={<PermissionRoute moduleName="Dashboard Overview" />}>
                  <Route path="system-overview" element={<SuperAdminOverview />} />
                </Route>
                <Route element={<PermissionRoute moduleName="Transaction History" />}>
                  <Route path="system-transactions" element={<SystemTransactions initialType="all" />} />
                  <Route path="system-balances" element={<SystemBalances />} />
                </Route>
                <Route element={<PermissionRoute moduleName="Payin Management" />}>
                  <Route path="system-payins" element={<SystemTransactions initialType="payment" />} />
                </Route>
                <Route element={<PermissionRoute moduleName="Payout Management" />}>
                  <Route path="system-payouts" element={<SystemTransactions initialType="withdrawal" />} />
                </Route>
              </Route>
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
