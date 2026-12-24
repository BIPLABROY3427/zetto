import Transaction from '../models/Transaction.mjs';
import User from '../models/User.mjs';
import {
    bindUpstreamOrder,
    initiatePayIn,
    initiatePayOut,
    queryBatchUpstream,
    queryUpstreamPayIn,
    queryUpstreamPayOut,
    upstreamBalance,
    upstreamUpiCheck,
    upstreamUtrCheck,
    verifySignature
} from '../services/aeropayService.mjs';
import { webhookQueue } from '../services/webhookQueue.mjs';
import { creditPayinReferralCommission } from '../services/referralService.mjs';

/**
 * Utility to send webhook to the Merchant (Queued)
 */
export const sendWebhookToMerchant = async (merchant, transaction) => {
    if (!merchant.callbackUrl) return;

    try {
        const payload = {
            transactionId: transaction.transactionId,
            status: transaction.status,
            amount: transaction.amount,
            type: transaction.type,
            timestamp: new Date().toISOString()
        };

        // Save payload initially
        transaction.webhookPayload = payload;
        transaction.webhookStatus = 'pending_retry'; // indicating it is queued
        await transaction.save();

        // Enqueue the job for reliable delivery with 3 retries
        await webhookQueue.add('send-webhook', {
            transactionId: transaction._id,
            merchantId: merchant._id,
            payload
        }, {
            attempts: 3,
            backoff: {
                type: 'exponential',
                delay: 5000 // 5s, 10s, 20s
            }
        });

    } catch (error) {
        console.error('Failed to enqueue webhook:', error.message);
    }
};

/**
 * @desc    Create a payment intent (Pay-In) via AeroPay
 * @route   POST /api/v1/gateway/payment
 * @access  Private (API Key)
 */
export const createPaymentIntent = async (req, res) => {
    try {
        const { amount: rawAmount, customerDetails, description } = req.body;
        const merchant = req.user;
        const amount = Math.round(Number(rawAmount) * 100) / 100;

        if (!Number.isFinite(amount) || amount < 100) {
            return res.status(400).json({ success: false, message: 'Minimum amount is 100 INR' });
        }

        if (merchant.isPayinEnabled === false) {
            return res.status(403).json({ success: false, message: 'Payin service is disabled for your account. Please contact support.' });
        }

        // Generate unique order ID
        const orderNo = `PAY_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

        // Calculate commission (Percentage + Flat)
        const payinSettings = merchant.commission?.payin || { percent: 10, flat: 0 };
        const commissionAmount = Math.round(((amount * (payinSettings.percent / 100)) + payinSettings.flat) * 100) / 100;
        const netAmount = amount - commissionAmount;

        // Create pending transaction
        const newTransaction = await Transaction.create({
            merchantId: merchant._id,
            transactionId: orderNo,
            type: 'payment',
            amount: amount,
            commissionAmount,
            status: 'pending',
            customerDetails,
            description: description || 'Payment received'
        });

        // Call AeroPay
        const aeroResponse = await initiatePayIn(orderNo, amount);

        if (aeroResponse.code === 0 && aeroResponse.data?.code_url) {
            // Update transaction with gateway order ID and explicit URL
            newTransaction.gatewayOrderId = aeroResponse.data.orderNo || orderNo; // Sometime gateway generates its own
            newTransaction.paymentUrl = aeroResponse.data.code_url;
            newTransaction.gatewayResponse = aeroResponse;
            await newTransaction.save();

            return res.status(200).json({
                success: true,
                message: 'Payment intent created',
                paymentUrl: aeroResponse.data.code_url,
                transactionId: orderNo
            });
        } else {
            // Gateway rejected
            newTransaction.status = 'failed';
            newTransaction.gatewayResponse = aeroResponse;
            await newTransaction.save();
            return res.status(500).json({ success: false, message: 'Gateway rejected the payment request' });
        }
    } catch (error) {
        console.error('Create Payment Intent Error:', error);
        res.status(500).json({ success: false, message: 'Failed to create payment' });
    }
};

/**
 * @desc    AeroPay Pay-In Webhook Callback
 * @route   POST /api/v1/gateway/aeropay/callback
 * @access  Public
 */
export const aeroPayInCallback = async (req, res) => {
    try {
        const payload = req.body;
        const data = payload.data ? payload.data : payload;
        const incomingSign = data.sign;

        // Verify signature (only data participates in signing as per docs)
        if (!verifySignature(data, incomingSign)) {
            return res.status(400).json({ success: false, message: 'invalid signature' });
        }

        const { orderNo, orderState, amount, realAmount, businessNo } = data;
        const finalAmount = realAmount || amount;

        // Find transaction
        const transaction = await Transaction.findOne({ transactionId: orderNo });
        if (!transaction) {
            return res.status(404).json({ success: false, message: 'order not found' });
        }

        if (businessNo) {
            transaction.gatewayOrderId = String(businessNo);
        }

        // Idempotency check: Already completed
        if (transaction.status === 'completed') {
            return res.status(200).send('ok');
        }

        // orderState mapping: 1 = Success, 2,4 = Failed
        if (String(orderState) === '1') {
            // Atomically transition status from pending to completed (prevents race-condition double credit)
            const updatedTx = await Transaction.findOneAndUpdate(
                { transactionId: orderNo, status: { $ne: 'completed' } },
                {
                    $set: {
                        status: 'completed',
                        gatewayResponse: data,
                        ...(businessNo && { gatewayOrderId: String(businessNo) })
                    }
                },
                { new: true }
            );

            if (!updatedTx) {
                // Already completed by another concurrent webhook or reconciliation cron!
                return res.status(200).send('ok');
            }

            // Atomically update merchant balance ONCE
            const merchant = await User.findOneAndUpdate(
                { _id: updatedTx.merchantId },
                {
                    $inc: {
                        walletBalance: updatedTx.amount - (updatedTx.commissionAmount || 0),
                        totalReceived: Number(finalAmount)
                    }
                },
                { new: true }
            );

            await creditPayinReferralCommission(updatedTx);

            // Fire webhook to merchant
            if (merchant) {
                sendWebhookToMerchant(merchant, updatedTx);
            }

            return res.status(200).send('ok');
        } else if (String(orderState) === '2' || String(orderState) === '4') {
            const updatedTx = await Transaction.findOneAndUpdate(
                { transactionId: orderNo, status: { $nin: ['completed', 'failed'] } },
                {
                    $set: {
                        status: 'failed',
                        ...(businessNo && { gatewayOrderId: String(businessNo) })
                    }
                },
                { new: true }
            );

            if (!updatedTx) return res.status(200).send('ok');

            const merchant = await User.findById(updatedTx.merchantId);
            if (merchant) sendWebhookToMerchant(merchant, updatedTx);

            return res.status(200).send('ok'); // ACK the webhook
        }

        // Pending states
        return res.status(200).send('ok');
    } catch (error) {
        console.error('AeroPay Callback Error:', error);
        res.status(500).json({ success: false, message: 'server error' });
    }
};

/**
 * @desc    Create a payout intent (Withdrawal) via AeroPay
 * @route   POST /api/v1/gateway/payout
 * @access  Private (API Key)
 */
export const createPayoutIntent = async (req, res) => {
    try {
        const { amount: rawAmount, bankDetails, description } = req.body;
        const merchant = req.user;
        const amount = Math.round(Number(rawAmount) * 100) / 100;

        if (!Number.isFinite(amount) || amount < 100) {
            return res.status(400).json({ success: false, message: 'Minimum withdrawal is 100 INR' });
        }

        if (merchant.isPayoutEnabled === false) {
            return res.status(403).json({ success: false, message: 'Payout service is disabled for your account. Please contact support.' });
        }

        if (!bankDetails || !bankDetails.accountNumber || !bankDetails.ifscCode || !bankDetails.accountName) {
            return res.status(400).json({ success: false, message: 'Complete bank details (accountNumber, ifscCode, accountName) are required' });
        }

        // Calculate commission (Percentage + Flat)
        const payoutSettings = merchant.commission?.payout || { percent: 3, flat: 10 };
        const payoutFee = Math.round(((amount * (payoutSettings.percent / 100)) + payoutSettings.flat) * 100) / 100;
        const totalDeduction = Math.round((amount + payoutFee) * 100) / 100;

        // Check frozen amount (Available Balance Check)
        const frozenAmt = merchant.frozenAmount || 0;
        if ((merchant.walletBalance - frozenAmt) < totalDeduction) {
            return res.status(400).json({ success: false, message: 'Insufficient available balance.' });
        }

        // Atomically deduct balance ensuring the balance is AT LEAST totalDeduction + frozenAmt
        const updatedMerchant = await User.findOneAndUpdate(
            { _id: merchant._id, walletBalance: { $gte: totalDeduction + frozenAmt } },
            {
                $inc: {
                    walletBalance: -totalDeduction,
                    totalWithdrawals: Number(amount)
                }
            },
            { new: true }
        );

        if (!updatedMerchant) {
            return res.status(400).json({ success: false, message: 'Insufficient balance' });
        }

        // Generate unique order ID
        const orderNo = `POUT_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const sanitizedBankDetails = {
            accountNumber: String(bankDetails.accountNumber || '').trim(),
            ifscCode: String(bankDetails.ifscCode || '').trim().toUpperCase(),
            accountName: String(bankDetails.accountName || '').trim(),
            mobile: String(bankDetails.mobile || '').trim(),
        };

        let newTransaction;
        try {
            newTransaction = await Transaction.create({
                merchantId: merchant._id,
                transactionId: orderNo,
                type: 'withdrawal',
                amount: amount,
                commissionAmount: payoutFee,
                status: 'pending',
                customerDetails: sanitizedBankDetails, // Save bank details here
                description: description || 'Payout request'
            });
        } catch (txCreateErr) {
            // Revert balance deduction if transaction creation fails
            await User.updateOne(
                { _id: merchant._id },
                {
                    $inc: {
                        walletBalance: totalDeduction,
                        totalWithdrawals: -Number(amount)
                    }
                }
            );
            throw txCreateErr;
        }

        // Call AeroPay
        try {
            const aeroResponse = await initiatePayOut(orderNo, amount, bankDetails);

            console.log("=== AEROPAY PAYOUT SUCCESS RESPONSE ===", aeroResponse);

            if (aeroResponse.isNetworkError) {
                newTransaction.gatewayResponse = aeroResponse;
                newTransaction.description = `Processing (Network/Timeout: ${aeroResponse.message})`;
                await newTransaction.save();
                return res.status(200).json({ success: true, message: 'Payout processing. Awaiting gateway confirmation.', transactionId: orderNo });
            }

            if (Number(aeroResponse.code) === 0) {
                newTransaction.gatewayResponse = aeroResponse;
                await newTransaction.save();
                return res.status(200).json({ success: true, message: 'Payout initiated successfully', transactionId: orderNo });
            }

            const createErrMsg = String(aeroResponse.msg || 'Gateway rejected payout');
            if (createErrMsg.toLowerCase().includes('balance') || createErrMsg.toLowerCase().includes('insufficient')) {
                await Transaction.findOneAndUpdate(
                    { transactionId: orderNo, status: 'pending' },
                    { $set: { status: 'queued', gatewayResponse: aeroResponse, description: 'Queued due to insufficient upstream balance' } },
                    { new: true }
                );

                return res.status(200).json({
                    success: true,
                    message: 'Payout queued due to system limits. It will be processed automatically.',
                    transactionId: orderNo
                });
            }

            // Valid JSON response with code != 0 means a definite create failure per AeroPay docs
            if (aeroResponse.hasValidCode) {
                const failedTx = await Transaction.findOneAndUpdate(
                    { transactionId: orderNo, status: { $nin: ['completed', 'failed', 'refunded', 'queued'] } },
                    {
                        $set: {
                            status: 'failed',
                            gatewayResponse: aeroResponse,
                            description: `Gateway create failure (code ${aeroResponse.code}): ${createErrMsg}`,
                        },
                    },
                    { new: true }
                );

                if (failedTx) {
                    await User.updateOne(
                        { _id: merchant._id },
                        {
                            $inc: {
                                walletBalance: totalDeduction,
                                totalWithdrawals: -Number(amount),
                            },
                        }
                    );
                }

                return res.status(400).json({
                    success: false,
                    message: createErrMsg,
                    code: aeroResponse.code,
                });
            }

            throw new Error(createErrMsg);
        } catch (aeroError) {
            console.log("=== AEROPAY PAYOUT ERROR ===", aeroError.message);
            const errMsg = aeroError.message || "";
            if (errMsg.toLowerCase().includes('balance') || errMsg.toLowerCase().includes('insufficient')) {
                const updatedTx = await Transaction.findOneAndUpdate(
                    { transactionId: orderNo, status: 'pending' },
                    { $set: { status: 'queued', description: 'Queued due to insufficient upstream balance' } },
                    { new: true }
                );

                return res.status(200).json({
                    success: true,
                    message: 'Payout queued due to system limits. It will be processed automatically.',
                    transactionId: orderNo
                });
            }

            // If it's a timeout or network glitch, do NOT refund immediately!
            // Upstream might have received the request. Let webhook/cron verify.
            if (
                errMsg.toLowerCase().includes('timeout') ||
                errMsg.toLowerCase().includes('econn') ||
                errMsg.toLowerCase().includes('network') ||
                errMsg.toLowerCase().includes('socket')
            ) {
                await Transaction.findOneAndUpdate(
                    { transactionId: orderNo, status: 'pending' },
                    { $set: { description: `Awaiting gateway confirmation (${errMsg})` } }
                );
                return res.status(200).json({
                    success: true,
                    message: 'Payout is processing. Awaiting gateway confirmation.',
                    transactionId: orderNo
                });
            }

            // Check upstream to be 100% sure before refunding
            let canRefund = false;
            try {
                const upstreamCheck = await queryUpstreamPayOut(orderNo);
                const orderState = String(upstreamCheck?.data?.orderState || '');
                if (orderState === '1') {
                    await Transaction.findOneAndUpdate(
                        { transactionId: orderNo },
                        { $set: { status: 'completed', gatewayResponse: upstreamCheck } }
                    );
                    return res.status(200).json({ success: true, message: 'Payout completed successfully', transactionId: orderNo });
                } else if (orderState === '2' || orderState === '4' || orderState === '5') {
                    canRefund = true;
                } else if (String(upstreamCheck?.code) === '500' && upstreamCheck?.msg?.includes("OrderNo not exist")) {
                    canRefund = true;
                } else if (orderState === '0' || (upstreamCheck?.data && orderState !== '')) {
                    // Pending upstream, wait for webhook
                    return res.status(200).json({
                        success: true,
                        message: 'Payout initiated, awaiting upstream confirmation.',
                        transactionId: orderNo
                    });
                }
            } catch (queryErr) {
                // If upstream check also fails, hold transaction as pending for safety
                console.warn("Could not query upstream payout on error:", queryErr.message);
                return res.status(200).json({
                    success: true,
                    message: 'Payout submitted. Awaiting gateway settlement.',
                    transactionId: orderNo
                });
            }

            if (canRefund) {
                // Revert balance only if gateway definitely did not process the payout
                const updatedTx = await Transaction.findOneAndUpdate(
                    { transactionId: orderNo, status: { $nin: ['completed', 'failed', 'refunded', 'queued'] } },
                    { $set: { status: 'failed', description: `Failed at gateway initiation: ${errMsg}` } },
                    { new: true }
                );

                if (updatedTx) {
                    await User.updateOne(
                        { _id: merchant._id },
                        {
                            $inc: {
                                walletBalance: totalDeduction,
                                totalWithdrawals: -Number(amount)
                            }
                        }
                    );
                }

                return res.status(500).json({ success: false, message: 'Gateway failed to initiate payout. Amount refunded.' });
            }

            return res.status(200).json({
                success: true,
                message: 'Payout processing. Awaiting gateway confirmation.',
                transactionId: orderNo
            });
        }
    } catch (error) {
        console.error('Create Payout Intent Error:', error);
        res.status(500).json({ success: false, message: 'Failed to create payout' });
    }
};

/**
 * @desc    AeroPay Pay-Out Webhook Callback
 * @route   POST /api/v1/gateway/aeropay/payoutcallback
 * @access  Public
 */
export const aeroPayOutCallback = async (req, res) => {
    try {
        const payload = req.body;
        console.log("=== INCOMING AEROPAY PAYOUT WEBHOOK ===", payload);

        // AeroPay Payout webhook nests the data inside a 'data' key
        const data = payload.data ? payload.data : payload;
        const incomingSign = data.sign;

        if (!verifySignature(data, incomingSign)) {
            return res.status(400).json({ success: false, message: 'invalid signature' });
        }

        const { orderNo, orderState, amount, businessNo } = data;

        const transaction = await Transaction.findOne({ transactionId: orderNo });
        if (!transaction) return res.status(404).json({ success: false, message: 'order not found' });

        // Idempotency and State handling
        if (transaction.status === 'failed' || transaction.status === 'refunded') {
            return res.status(200).send('ok');
        }
        if (transaction.status === 'completed' && String(orderState) !== '5') {
            return res.status(200).send('ok');
        }

        if (businessNo) {
            transaction.gatewayOrderId = String(businessNo);
        }

        if (String(orderState) === '1') {
            const updatedTx = await Transaction.findOneAndUpdate(
                { transactionId: orderNo, status: { $nin: ['completed', 'failed', 'refunded'] } },
                {
                    $set: {
                        status: 'completed',
                        gatewayResponse: data,
                        ...(businessNo && { gatewayOrderId: String(businessNo) })
                    }
                },
                { new: true }
            );

            if (!updatedTx) return res.status(200).send('ok');

            const merchant = await User.findById(updatedTx.merchantId);
            if (merchant) sendWebhookToMerchant(merchant, updatedTx);

            return res.status(200).send('ok');
        } else if (['2', '4', '5'].includes(String(orderState))) {
            // Failed (2,4) or Reversed (5) -> Refund amount + fee
            const newStatus = String(orderState) === '5' ? 'refunded' : 'failed';
            const blockedStatuses = String(orderState) === '5'
                ? ['failed', 'refunded']
                : ['completed', 'failed', 'refunded'];

            const updatedTx = await Transaction.findOneAndUpdate(
                { transactionId: orderNo, status: { $nin: blockedStatuses } },
                {
                    $set: {
                        status: newStatus,
                        gatewayResponse: data,
                        ...(businessNo && { gatewayOrderId: String(businessNo) })
                    }
                },
                { new: true }
            );

            if (!updatedTx) return res.status(200).send('ok');

            const refundAmount = updatedTx.amount + (updatedTx.commissionAmount || 0);

            const merchant = await User.findOneAndUpdate(
                { _id: updatedTx.merchantId },
                {
                    $inc: {
                        walletBalance: refundAmount,
                        totalWithdrawals: -updatedTx.amount
                    }
                },
                { new: true }
            );

            if (merchant) sendWebhookToMerchant(merchant, updatedTx);
            return res.status(200).send('ok');
        }

        return res.status(200).send('ok');
    } catch (error) {
        console.error('AeroPay Payout Callback Error:', error);
        res.status(500).json({ success: false, message: 'server error' });
    }
};

/**
 * @desc    Query Pay-In Order Status
 * @route   GET /api/v1/gateway/payin/query?orderNo=...
 * @access  Private (API Key)
 */
export const queryPayinOrder = async (req, res) => {
    try {
        const { orderNo } = req.query;
        if (!orderNo) return res.status(400).json({ success: false, message: 'orderNo is required' });

        const transaction = await Transaction.findOne({ transactionId: orderNo, merchantId: req.user._id });
        if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });

        // Optionally, check upstream if pending
        if (transaction.status === 'pending') {
            try {
                const upstreamStatus = await queryUpstreamPayIn(orderNo);
                if (upstreamStatus && upstreamStatus.data) {
                    const newOrderState = String(upstreamStatus.data.orderState);
                    const actualAmount = upstreamStatus.data.amount;

                    if (newOrderState === '1') {
                        const updatedTx = await Transaction.findOneAndUpdate(
                            { _id: transaction._id, status: { $ne: 'completed' } },
                            { $set: { status: 'completed', gatewayResponse: upstreamStatus } },
                            { new: true }
                        );

                        if (updatedTx) {
                            await User.findOneAndUpdate(
                                { _id: updatedTx.merchantId },
                                { $inc: { walletBalance: updatedTx.amount - (updatedTx.commissionAmount || 0), totalReceived: Number(actualAmount || updatedTx.amount) } }
                            );

                            await creditPayinReferralCommission(updatedTx);

                            const merchant = await User.findById(updatedTx.merchantId);
                            if (merchant) sendWebhookToMerchant(merchant, updatedTx);
                            transaction.status = 'completed';
                        }

                        return res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount, paymentUrl: transaction.paymentUrl || null, upstreamData: upstreamStatus });
                    } else if (newOrderState === '2' || newOrderState === '4') {
                        const updatedTx = await Transaction.findOneAndUpdate(
                            { _id: transaction._id, status: { $nin: ['completed', 'failed'] } },
                            { $set: { status: 'failed', gatewayResponse: upstreamStatus } },
                            { new: true }
                        );

                        if (updatedTx) {
                            const merchant = await User.findById(updatedTx.merchantId);
                            if (merchant) sendWebhookToMerchant(merchant, updatedTx);
                            transaction.status = 'failed';
                        }

                        return res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount, paymentUrl: transaction.paymentUrl || null, upstreamData: upstreamStatus });
                    }
                }
            } catch (err) {
                // Ignore upstream error and just return local
            }
        }

        res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount, paymentUrl: transaction.paymentUrl || null });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

/**
 * @desc    Query Pay-Out Order Status
 * @route   GET /api/v1/gateway/payout/query?orderNo=...
 * @access  Private (API Key)
 */
export const queryPayoutOrder = async (req, res) => {
    try {
        const { orderNo } = req.query;
        if (!orderNo) return res.status(400).json({ success: false, message: 'orderNo is required' });

        const transaction = await Transaction.findOne({ transactionId: orderNo, merchantId: req.user._id });
        if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });

        if (transaction.status === 'pending') {
            try {
                const upstreamStatus = await queryUpstreamPayOut(orderNo);

                if (upstreamStatus && String(upstreamStatus.code) === '500' && upstreamStatus.msg && upstreamStatus.msg.includes("OrderNo not exist")) {
                    const updatedTx = await Transaction.findOneAndUpdate(
                        { transactionId: orderNo, status: { $nin: ['completed', 'failed', 'refunded'] } },
                        { $set: { status: 'failed', gatewayResponse: upstreamStatus } },
                        { new: true }
                    );

                    if (updatedTx) {
                        const refundAmount = updatedTx.amount + (updatedTx.commissionAmount || 0);
                        await User.findOneAndUpdate(
                            { _id: updatedTx.merchantId },
                            { $inc: { walletBalance: refundAmount, totalWithdrawals: -updatedTx.amount } }
                        );

                        const merchant = await User.findById(updatedTx.merchantId);
                        if (merchant) sendWebhookToMerchant(merchant, updatedTx);

                        transaction.status = 'failed';
                    }

                    return res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount, upstreamData: upstreamStatus });
                }

                if (upstreamStatus && upstreamStatus.data) {
                    const newOrderState = String(upstreamStatus.data.orderState);
                    const businessNo = upstreamStatus.data?.businessNo;

                    if (newOrderState === '1') {
                        const updatedTx = await Transaction.findOneAndUpdate(
                            { transactionId: orderNo, status: { $nin: ['completed', 'failed', 'refunded'] } },
                            {
                                $set: {
                                    status: 'completed',
                                    gatewayResponse: upstreamStatus,
                                    ...(businessNo && { gatewayOrderId: String(businessNo) }),
                                },
                            },
                            { new: true }
                        );

                        if (updatedTx) {
                            const merchant = await User.findById(updatedTx.merchantId);
                            if (merchant) sendWebhookToMerchant(merchant, updatedTx);
                            transaction.status = 'completed';
                        }

                        return res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount, upstreamData: upstreamStatus });
                    } else if (newOrderState === '2' || newOrderState === '4' || newOrderState === '5') {
                        const nextStatus = newOrderState === '5' ? 'refunded' : 'failed';
                        const blockedStatuses = newOrderState === '5'
                            ? ['failed', 'refunded']
                            : ['completed', 'failed', 'refunded'];
                        const updatedTx = await Transaction.findOneAndUpdate(
                            { transactionId: orderNo, status: { $nin: blockedStatuses } },
                            {
                                $set: {
                                    status: nextStatus,
                                    gatewayResponse: upstreamStatus,
                                    ...(businessNo && { gatewayOrderId: String(businessNo) }),
                                },
                            },
                            { new: true }
                        );

                        if (updatedTx) {
                            const refundAmount = updatedTx.amount + (updatedTx.commissionAmount || 0);
                            await User.findOneAndUpdate(
                                { _id: updatedTx.merchantId },
                                { $inc: { walletBalance: refundAmount, totalWithdrawals: -updatedTx.amount } }
                            );

                            const merchant = await User.findById(updatedTx.merchantId);
                            if (merchant) sendWebhookToMerchant(merchant, updatedTx);
                            transaction.status = nextStatus;
                        }

                        return res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount, upstreamData: upstreamStatus });
                    }
                }
            } catch (err) { }
        }

        res.status(200).json({ success: true, status: transaction.status, amount: transaction.amount });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

/**
 * @desc    Get Merchant Zetto Wallet Balance
 * @route   GET /api/v1/gateway/balance
 * @access  Private (API Key)
 */
export const getMerchantBalance = async (req, res) => {
    try {
        const merchant = req.user;
        res.status(200).json({
            success: true,
            balance: merchant.walletBalance,
            currency: 'INR'
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

/**
 * @desc    Check UTR validity (Pass-through)
 * @route   POST /api/v1/gateway/utrcheck
 * @access  Private (API Key)
 */
export const checkUtr = async (req, res) => {
    try {
        const { utr } = req.body;
        if (!utr) return res.status(400).json({ success: false, message: 'UTR is required' });

        const upstreamRes = await upstreamUtrCheck(utr);
        res.status(200).json({ success: true, data: upstreamRes });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to verify UTR' });
    }
};

/**
 * @desc    Check UPI validity (Pass-through)
 * @route   POST /api/v1/gateway/upicheck
 * @access  Private (API Key)
 */
export const checkUpi = async (req, res) => {
    try {
        const { upi } = req.body;
        if (!upi) return res.status(400).json({ success: false, message: 'UPI ID is required' });

        const upstreamRes = await upstreamUpiCheck(upi);
        res.status(200).json({ success: true, data: upstreamRes });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to verify UPI' });
    }
};

/**
 * @desc    Get Superadmin System Health (Upstream Balance & Total Volume)
 * @route   GET /api/v1/gateway/system/health
 * @access  Private (SuperAdmin)
 */
export const getSystemHealth = async (req, res) => {
    try {
        // Only allow superadmin
        if (req.user.role !== 'superadmin') {
            return res.status(403).json({ success: false, message: 'Unauthorized access' });
        }

        // 1. Fetch real upstream balance from AeroPay
        let upstreamData = { balance: 0, status: 'error' };
        try {
            const aeroBal = await upstreamBalance();
            if (aeroBal.code === 0) {
                upstreamData = {
                    balance: aeroBal.data?.balance || 0,
                    status: 'online'
                };
            }
        } catch (err) {
            console.error('Failed to fetch upstream balance', err.message);
        }

        // 2. Aggregate local system volume (Today)
        const now = new Date();
        const startOfDay = new Date(now);
        startOfDay.setHours(0, 0, 0, 0);

        const startOfYesterday = new Date(startOfDay);
        startOfYesterday.setDate(startOfYesterday.getDate() - 1);

        const aggregateVolumeToday = await Transaction.aggregate([
            {
                $match: {
                    status: 'completed',
                    createdAt: { $gte: startOfDay }
                }
            },
            {
                $group: {
                    _id: "$type",
                    totalAmount: { $sum: "$amount" },
                    totalCommission: { $sum: "$commissionAmount" },
                    count: { $sum: 1 }
                }
            }
        ]);

        const aggregateVolumeYesterday = await Transaction.aggregate([
            {
                $match: {
                    status: 'completed',
                    createdAt: { $gte: startOfYesterday, $lt: startOfDay }
                }
            },
            {
                $group: {
                    _id: "$type",
                    totalAmount: { $sum: "$amount" },
                    totalCommission: { $sum: "$commissionAmount" },
                    count: { $sum: 1 }
                }
            }
        ]);

        const formatMetrics = (aggData) => {
            let payins = { amount: 0, commission: 0, count: 0 };
            let payouts = { amount: 0, commission: 0, count: 0 };
            aggData.forEach(item => {
                if (item._id === 'payment') payins = { amount: item.totalAmount, commission: item.totalCommission, count: item.count };
                else if (item._id === 'withdrawal') payouts = { amount: item.totalAmount, commission: item.totalCommission, count: item.count };
            });
            return { payins, payouts };
        };

        // 3. Aggregate total wallet balance across all users
        const userBalanceAgg = await User.aggregate([
            { $group: { _id: null, totalWallet: { $sum: "$walletBalance" } } }
        ]);
        const totalUserBalance = userBalanceAgg.length > 0 ? userBalanceAgg[0].totalWallet : 0;

        res.status(200).json({
            success: true,
            upstream: upstreamData,
            totalUserBalance: totalUserBalance,
            todayMetrics: formatMetrics(aggregateVolumeToday),
            yesterdayMetrics: formatMetrics(aggregateVolumeYesterday)
        });

    } catch (error) {
        console.error('System Health Error:', error);
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

/**
 * @desc    Force-bind UTR to Pay-In Order Upstream (/api/payIn/bind)
 * @route   POST /api/v1/gateway/payin/bind
 * @access  Private (API Key or JWT)
 */
export const bindPayinOrder = async (req, res) => {
    try {
        const cleanOrderNo = String(req.body?.orderNo || '').trim();
        const cleanUtr = String(req.body?.utr || '').trim();

        if (!cleanOrderNo || !cleanUtr) {
            return res.status(400).json({ success: false, message: 'orderNo and utr are required' });
        }

        if (cleanUtr.length < 6 || cleanUtr.length > 50) {
            return res.status(400).json({ success: false, message: 'Please enter a valid UTR number' });
        }

        const isPrivileged = req.user.role === 'superadmin' || req.user.role === 'admin';
        const txQuery = isPrivileged
            ? { transactionId: cleanOrderNo, type: 'payment' }
            : { transactionId: cleanOrderNo, merchantId: req.user._id, type: 'payment' };

        const transaction = await Transaction.findOne(txQuery);
        if (!transaction) {
            return res.status(404).json({ success: false, message: 'PayIn transaction not found' });
        }

        if (transaction.status === 'completed') {
            return res.status(400).json({ success: false, message: 'This PayIn order is already completed' });
        }

        const upstreamStatus = await bindUpstreamOrder(cleanOrderNo, cleanUtr);
        if (!upstreamStatus || typeof upstreamStatus !== 'object' || Number(upstreamStatus.code) !== 0) {
            return res.status(400).json({
                success: false,
                message: upstreamStatus?.msg || 'Gateway failed to bind UTR to order',
                data: upstreamStatus || null,
            });
        }

        await Transaction.updateOne(
            { _id: transaction._id },
            {
                $set: {
                    gatewayOrderId: cleanUtr,
                    gatewayResponse: upstreamStatus,
                },
            }
        );

        // Immediately check upstream order status so if AeroPay settled it, wallet credits at once safely
        let finalStatus = transaction.status;
        let queryData = null;
        try {
            queryData = await queryUpstreamPayIn(cleanOrderNo);
            if (queryData?.data && String(queryData.data.orderState) === '1') {
                const updatedTx = await Transaction.findOneAndUpdate(
                    { _id: transaction._id, status: { $ne: 'completed' } },
                    {
                        $set: {
                            status: 'completed',
                            gatewayOrderId: cleanUtr,
                            gatewayResponse: queryData,
                        },
                    },
                    { new: true }
                );
                if (updatedTx) {
                    const actualAmount = queryData.data.amount;
                    await User.findOneAndUpdate(
                        { _id: updatedTx.merchantId },
                        {
                            $inc: {
                                walletBalance: updatedTx.amount - (updatedTx.commissionAmount || 0),
                                totalReceived: Number(actualAmount || updatedTx.amount),
                            },
                        }
                    );
                    await creditPayinReferralCommission(updatedTx);
                    const merchant = await User.findById(updatedTx.merchantId);
                    if (merchant) sendWebhookToMerchant(merchant, updatedTx);
                }
                finalStatus = 'completed';
            }
        } catch {
            // Non-fatal: webhook or reconciliation cron will complete settlement if still pending
        }

        return res.status(200).json({
            success: true,
            message:
                finalStatus === 'completed'
                    ? 'UTR bound & PayIn order marked completed!'
                    : upstreamStatus.msg || 'UTR bound to AeroPay order successfully.',
            status: finalStatus,
            data: upstreamStatus,
            upstreamQuery: queryData,
        });
    } catch (error) {
        console.error('Bind PayIn Order Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to bind order upstream' });
    }
};

/**
 * @desc    Batch Query Pay-In Orders
 * @route   POST /api/v1/gateway/payin/querybatch
 * @access  Private (API Key)
 */
export const queryBatchPayinOrders = async (req, res) => {
    try {
        const { orders } = req.body; // e.g. "ORD123,ORD124"
        if (!orders) {
            return res.status(400).json({ success: false, message: 'orders parameter is required (comma separated)' });
        }

        const upstreamStatus = await queryBatchUpstream(orders);
        res.status(200).json({ success: true, data: upstreamStatus });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to query batch upstream' });
    }
};
