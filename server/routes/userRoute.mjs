import express from 'express';
import {
  getBroadcastHistory,
  getEmailAudienceStats,
  sendBroadcastEmail,
  sendTestBroadcastEmail,
} from '../controllers/emailBroadcastController.mjs';
import {
  adminAddUserIpWhitelist,
  adminGenerateUserApiKey,
  adminGetUserIpWhitelist,
  adminRemoveUserIpWhitelist,
  adminToggleUserIpWhitelist,
} from '../controllers/settingsController.mjs';
import { adminUpdateUserPassword, approveKYC, createUser, deleteUser, getAllUsers, getMyProfile, getUserById, getUserLoginSessions, getUserTransactions, rejectKYC, revokeUserSessions, updateAllUsersCommission, updateMyProfile, updateUserPermissions, updateUserRole, uploadKYC } from '../controllers/userController.mjs';
import { requireRole, verifyAuth } from '../middlewares/roleAuth.mjs';

const router = express.Router();

// All routes below require the user to be logged in
router.use(verifyAuth);

// Get my profile
router.get('/me', getMyProfile);

// KYC upload route
router.post('/kyc/upload', uploadKYC);

// Update own profile
router.put('/profile', updateMyProfile);

// Get all users (Superadmin and Admin can view)
router.get('/', requireRole('superadmin', 'admin'), getAllUsers);

// Bulk commission update (Superadmin only)
router.put('/bulk-commission', requireRole('superadmin'), updateAllUsersCommission);

// Superadmin broadcast email routes (must stay above /:id routes)
router.get('/email-broadcast/audience', requireRole('superadmin'), getEmailAudienceStats);
router.get('/email-broadcast/history', requireRole('superadmin'), getBroadcastHistory);
router.post('/email-broadcast/test', requireRole('superadmin'), sendTestBroadcastEmail);
router.post('/email-broadcast/send', requireRole('superadmin'), sendBroadcastEmail);

// Create user (Superadmin & Admin with permission)
router.post('/', requireRole('superadmin', 'admin'), createUser);

// Update user role (Only Superadmin can update)
router.put('/:id/role', requireRole('superadmin'), updateUserRole);

// Update user permissions (Superadmin & Admin with permission)
router.put('/:id/permissions', requireRole('superadmin', 'admin'), updateUserPermissions);

// Direct admin password change without verification
router.put('/:id/password', requireRole('superadmin', 'admin'), adminUpdateUserPassword);

// Delete user (Superadmin & Admin with permission)
router.delete('/:id', requireRole('superadmin', 'admin'), deleteUser);

// Get user specific transactions (Superadmin and Admin can view)
router.get('/:id/transactions', requireRole('superadmin', 'admin'), getUserTransactions);

// Get user login sessions and activity history (Superadmin and Admin can view)
router.get('/:id/sessions', requireRole('superadmin', 'admin'), getUserLoginSessions);

// Revoke one or all active user login sessions
router.delete('/:id/sessions', requireRole('superadmin', 'admin'), revokeUserSessions);

// Admin user API key & IP whitelist management
router.post('/:id/apikey/generate', requireRole('superadmin', 'admin'), adminGenerateUserApiKey);
router.get('/:id/ip-whitelist', requireRole('superadmin', 'admin'), adminGetUserIpWhitelist);
router.post('/:id/ip-whitelist', requireRole('superadmin', 'admin'), adminAddUserIpWhitelist);
router.put('/:id/ip-whitelist/toggle', requireRole('superadmin', 'admin'), adminToggleUserIpWhitelist);
router.delete('/:id/ip-whitelist/:ipId', requireRole('superadmin', 'admin'), adminRemoveUserIpWhitelist);

// Get single user details by ID (Superadmin and Admin can view)
router.get('/:id', requireRole('superadmin', 'admin'), getUserById);

// Approve KYC (Superadmin & Admin with permission)
router.put('/:id/kyc/approve', requireRole('superadmin', 'admin'), approveKYC);

// Reject KYC (Superadmin & Admin with permission)
router.put('/:id/kyc/reject', requireRole('superadmin', 'admin'), rejectKYC);

export default router;
