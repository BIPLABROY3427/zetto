import express from "express";
import {
  cancelPayoutQueue,
  getAdminAnalytics,
  getAllSystemTransactions,
  getDashboardStats,
  getKLineData,
  getTransactions,
  resendWebhook,
  syncTransactionStatus,
} from '../controllers/dashboardController.mjs';
import {
  addWhitelistedIp,
  getIpWhitelist,
  removeWhitelistedIp,
  resetApiKey,
  resetWebhookSecret,
  toggleIpWhitelist,
  updateWebhooks,
} from '../controllers/settingsController.mjs';
import {
  getMyReferrals,
  getReferralSettings,
  updateReferralSettings,
} from '../controllers/referralController.mjs';
import {
  createUsdtWithdrawRequest,
  getAdminUsdtWithdrawals,
  getMyUsdtWithdrawals,
  processAdminUsdtWithdrawal,
} from '../controllers/usdtWithdrawController.mjs';
import { requireRole, verifyAuth } from "../middlewares/roleAuth.mjs";

const router = express.Router();

router.get("/stats", verifyAuth, getDashboardStats);
router.get("/kline", verifyAuth, getKLineData);
router.get("/transactions", verifyAuth, getTransactions);
router.post("/transactions/:id/resend-webhook", verifyAuth, resendWebhook);
router.get("/referrals", verifyAuth, getMyReferrals);
router.get("/usdt-withdrawals", verifyAuth, getMyUsdtWithdrawals);
router.post("/usdt-withdrawals", verifyAuth, createUsdtWithdrawRequest);
router.get("/admin/referral-settings", verifyAuth, requireRole('superadmin'), getReferralSettings);
router.put("/admin/referral-settings", verifyAuth, requireRole('superadmin'), updateReferralSettings);
router.get("/admin/usdt-withdrawals", verifyAuth, requireRole('superadmin'), getAdminUsdtWithdrawals);
router.put("/admin/usdt-withdrawals/:id", verifyAuth, requireRole('superadmin'), processAdminUsdtWithdrawal);
router.get("/admin/transactions", verifyAuth, requireRole('superadmin', 'admin'), getAllSystemTransactions);
router.post("/admin/transactions/:id/sync", verifyAuth, requireRole('superadmin', 'admin'), syncTransactionStatus);
router.post('/admin/transactions/:id/cancel-payout', verifyAuth, requireRole('superadmin', 'admin'), cancelPayoutQueue);
router.get("/admin/analytics", verifyAuth, requireRole('superadmin', 'admin'), getAdminAnalytics);
router.put("/settings/webhooks", verifyAuth, updateWebhooks);
router.post("/settings/apikey/reset", verifyAuth, resetApiKey);
router.post('/settings/webhook-secret/reset', verifyAuth, resetWebhookSecret);
router.get('/settings/ip-whitelist', verifyAuth, getIpWhitelist);
router.post('/settings/ip-whitelist', verifyAuth, addWhitelistedIp);
router.put('/settings/ip-whitelist/toggle', verifyAuth, toggleIpWhitelist);
router.delete('/settings/ip-whitelist/:ipId', verifyAuth, removeWhitelistedIp);

export default router;
