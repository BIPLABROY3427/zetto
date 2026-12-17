import express from 'express';
import {
  appAdminLogin,
  appAdminSetup,
  createAdminPayout,
  deleteAdminPayout,
  deleteAppDeposit,
  getAdminAppUserDetails,
  getAdminAppUsers,
  getAdminFrozenBalances,
  getAdminOverview,
  getAdminSetupStatus,
  reviewAdminPayout,
  reviewAppDeposit,
  sendAdminNotification,
  toggleAppUserStatus,
  updateUsdtConfig,
} from '../controllers/appAdminController.mjs';
import {
  appChangePassword,
  appForgotPassword,
  appLogin,
  appLogout,
  appRefreshToken,
  appRegister,
  appResendOtp,
  appResetPassword,
  appVerifyOtp,
} from '../controllers/appAuthController.mjs';
import {
  addBankAccount,
  addUpiId,
  clearNotifications,
  deleteBankAccount,
  deleteUpiId,
  getAppProfile,
  getAppSettings,
  getBankAccounts,
  getNotifications,
  getUpiIds,
  lookupBankIfsc,
  markNotificationRead,
  setPrimaryBankAccount,
  setPrimaryUpiId,
  updateAppProfile,
  updateAppSettings,
  updateBankAccount,
} from '../controllers/appProfileController.mjs';
import {
  confirmPayoutPayment,
  createDepositQr,
  getDepositReceipt,
  getDepositStatus,
  getHomeDashboard,
  getPayoutRequests,
  getTransactionById,
  getTransactions,
  getUsdtInfo,
  handleZettoPayWebhook,
  startInternalZettoPaySyncJob,
  streamPayoutFeed,
  submitUsdtDeposit,
} from '../controllers/appWalletController.mjs';
import { startAppPayoutFeedEngine } from '../services/appPayoutFeedService.mjs';
import { requireAppAdmin, verifyAppAuth } from '../middlewares/appAuth.mjs';
import { authLimiter, otpLimiter } from '../middlewares/rateLimiter.mjs';

const router = express.Router();
startInternalZettoPaySyncJob();
startAppPayoutFeedEngine();

// ==================================================
// APP HEALTH CHECK
// ==================================================
router.get('/', (req, res) => {
  return res.status(200).json({ status: true, message: 'Zetto App API Running 🚀' });
});

// ==================================================
// APP AUTHENTICATION (/api/app/auth/*)
// ==================================================
router.post('/auth/register', authLimiter, appRegister);
router.post('/auth/resend-otp', otpLimiter, appResendOtp);
router.post('/auth/verify-otp', otpLimiter, appVerifyOtp);
router.post('/auth/login', authLimiter, appLogin);
router.post('/auth/refresh-token', appRefreshToken);
router.post('/auth/forgot-password', otpLimiter, appForgotPassword);
router.post('/auth/reset-password', otpLimiter, appResetPassword);
router.put('/auth/change-password', verifyAppAuth, appChangePassword);
router.post('/auth/logout', verifyAppAuth, appLogout);

// ==================================================
// APP WALLET, TRANSACTIONS, DEPOSITS & PAYOUTS
// ==================================================
router.get('/dashboard', verifyAppAuth, getHomeDashboard);
router.get('/transactions', verifyAppAuth, getTransactions);
router.get('/transactions/:id', verifyAppAuth, getTransactionById);

router.post('/deposit/qr', verifyAppAuth, createDepositQr);
router.post('/deposit/webhook', handleZettoPayWebhook);
router.get('/deposit/status/:referenceId', verifyAppAuth, getDepositStatus);
router.get('/deposit/receipt/:referenceId', verifyAppAuth, getDepositReceipt);

router.get('/usdt/info', verifyAppAuth, getUsdtInfo);
router.post('/usdt/verify', verifyAppAuth, submitUsdtDeposit);

router.get('/payouts', verifyAppAuth, getPayoutRequests);
router.get('/payouts/stream', verifyAppAuth, streamPayoutFeed);
router.post('/payouts/:id/confirm', verifyAppAuth, confirmPayoutPayment);

// ==================================================
// APP PROFILE, BANKS, UPI, SETTINGS & NOTIFICATIONS
// ==================================================
router.get('/profile', verifyAppAuth, getAppProfile);
router.put('/profile', verifyAppAuth, updateAppProfile);

router.get('/banks/ifsc/:ifscCode', verifyAppAuth, lookupBankIfsc);
router.get('/banks', verifyAppAuth, getBankAccounts);
router.post('/banks', verifyAppAuth, addBankAccount);
router.put('/banks/:bankId', verifyAppAuth, updateBankAccount);
router.put('/banks/:bankId/primary', verifyAppAuth, setPrimaryBankAccount);
router.delete('/banks/:bankId', verifyAppAuth, deleteBankAccount);

router.get('/upis', verifyAppAuth, getUpiIds);
router.post('/upis', verifyAppAuth, addUpiId);
router.put('/upis/:upiId/primary', verifyAppAuth, setPrimaryUpiId);
router.delete('/upis/:upiId', verifyAppAuth, deleteUpiId);

router.get('/settings', verifyAppAuth, getAppSettings);
router.put('/settings', verifyAppAuth, updateAppSettings);

router.get('/notifications', verifyAppAuth, getNotifications);
router.put('/notifications/:id/read', verifyAppAuth, markNotificationRead);
router.delete('/notifications', verifyAppAuth, clearNotifications);

// ==================================================
// APP ADMIN CONSOLE ROUTES (/api/app/admin/*)
// ==================================================
router.get('/admin/setup-status', getAdminSetupStatus);
router.post('/admin/setup', authLimiter, appAdminSetup);
router.post('/admin/login', authLimiter, appAdminLogin);
router.get('/admin/overview', verifyAppAuth, requireAppAdmin, getAdminOverview);
router.put('/admin/usdt-config', verifyAppAuth, requireAppAdmin, updateUsdtConfig);
router.put('/admin/deposits/:id/status', verifyAppAuth, requireAppAdmin, reviewAppDeposit);
router.delete('/admin/deposits/:id', verifyAppAuth, requireAppAdmin, deleteAppDeposit);
router.post('/admin/payouts', verifyAppAuth, requireAppAdmin, createAdminPayout);
router.put('/admin/payouts/:id/status', verifyAppAuth, requireAppAdmin, reviewAdminPayout);
router.delete('/admin/payouts/:id', verifyAppAuth, requireAppAdmin, deleteAdminPayout);
router.post('/admin/notifications', verifyAppAuth, requireAppAdmin, sendAdminNotification);
router.get('/admin/users', verifyAppAuth, requireAppAdmin, getAdminAppUsers);
router.get('/admin/frozen-balances', verifyAppAuth, requireAppAdmin, getAdminFrozenBalances);
router.get('/admin/users/:id', verifyAppAuth, requireAppAdmin, getAdminAppUserDetails);
router.put('/admin/users/:id/status', verifyAppAuth, requireAppAdmin, toggleAppUserStatus);

export default router;
