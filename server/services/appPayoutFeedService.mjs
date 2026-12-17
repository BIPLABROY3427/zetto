import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { redisClient } from '../config/config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NAMES_PATH = path.resolve(__dirname, '../data/payoutFeedUsers.json');

const FALLBACK_NAMES = [
  'Amit Sharma',
  'Rahul Verma',
  'Vikram Yadav',
  'Ankit Gupta',
  'Manish Patel',
  'Deepak Mishra',
  'Karan Malhotra',
  'Arjun Mehta',
  'Rohan Singh',
  'Suresh Kumar',
];

let cachedNames = FALLBACK_NAMES;
try {
  const raw = fs.readFileSync(NAMES_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed) && parsed.length > 0) {
    cachedNames = parsed.filter((n) => typeof n === 'string' && n.trim().length > 1);
  }
} catch {
  cachedNames = FALLBACK_NAMES;
}

const FEED_LIST_KEY = 'zetto:app:payout_feed:list';
const FEED_LOCK_KEY = 'zetto:app:payout_feed:leader';
const FEED_CHANNEL = 'zetto:app:payout_feed:events';
const INSTANCE_ID = `w_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;

const TARGET_FEED_SIZE = 46;
const MIN_FEED_SIZE = 35;
const MAX_FEED_SIZE = 60;
const FEED_SCHEMA_VERSION = 8;
const MIN_PROCESSING_MS = 30000;
const MAX_PROCESSING_MS = 45000;
const MAX_CONCURRENT_PROCESSING = 12;
const PAID_REMOVE_AFTER_MS = 3400;
const FAILED_REMOVE_AFTER_MS = 3200;
const EXTRA_COMMISSION_RATE = 0.06;

let queueTarget = 48;

const BANK_PREFIXES = ['HDFC', 'SBIN', 'ICIC', 'UTIB', 'KKBK', 'BARB', 'CNRB', 'PUNB'];
const UPI_HANDLES = ['okhdfcbank', 'okicici', 'ybl', 'oksbi', 'axl', 'ibl'];

const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const pickRandom = (arr) => arr[randInt(0, arr.length - 1)];

const pickUniqueName = (existingItems = []) => {
  const activeNames = new Set(existingItems.map((i) => i.holder));
  const unused = cachedNames.filter((name) => !activeNames.has(name));
  if (unused.length > 0) {
    return pickRandom(unused);
  }
  return pickRandom(cachedNames);
};

/**
 * Generates ₹100–₹15,000 weighted heavily toward ₹100–₹1,000 (~82% small amounts).
 */
const generateWeightedAmount = () => {
  if (Math.random() < 0.82) {
    const step = Math.random() < 0.5 ? 5 : 10;
    const raw = randInt(100, 1000);
    return Math.max(100, Math.min(1000, Math.round(raw / step) * step));
  }
  const step = Math.random() < 0.5 ? 50 : 100;
  const raw = randInt(1050, 15000);
  return Math.max(1050, Math.min(15000, Math.round(raw / step) * step));
};

/**
 * Always produces a today timestamp 1 to 15 minutes in the past (never future).
 */
const generatePastTodayIso = (minMinutes = 1, maxMinutes = 15) => {
  const minMs = minMinutes * 60 * 1000;
  const maxMs = maxMinutes * 60 * 1000;
  const pastTime = Date.now() - randInt(minMs, maxMs);
  return new Date(pastTime).toISOString();
};

const generateMaskedAccountNumber = () => {
  const first4 = randInt(1000, 9999);
  const last3 = randInt(100, 999);
  return `${first4}*****${last3}`;
};

const generateMaskedIfsc = () => {
  const bank = pickRandom(BANK_PREFIXES);
  const tail2 = randInt(10, 99);
  return `${bank}*****${tail2}`;
};

const generateMaskedUpi = (holderName) => {
  const parts = String(holderName || 'user')
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0] || 'user';
  const handle = pickRandom(UPI_HANDLES);
  return `${first.slice(0, 2)}***@${handle.slice(0, 2)}***`;
};

const createFeedItem = (existingItems = [], initialStatus = 'Pending', pastRange = [1, 15]) => {
  const holder = pickUniqueName(existingItems);
  const maskedAccount = generateMaskedAccountNumber();
  const id = `PO${Date.now().toString().slice(-5)}${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  const now = Date.now();
  const amount = generateWeightedAmount();
  const commissionAmount = Number((amount * EXTRA_COMMISSION_RATE).toFixed(2));
  return {
    id,
    date: generatePastTodayIso(pastRange[0], pastRange[1]),
    amount,
    commissionRate: 6,
    commissionAmount,
    status: initialStatus,
    processingAt: initialStatus === 'Processing' ? now - randInt(0, 8000) : null,
    processingDurationMs:
      initialStatus === 'Processing' ? randInt(MIN_PROCESSING_MS, MAX_PROCESSING_MS) : null,
    paidAt: initialStatus === 'Successful' ? now - randInt(0, 1400) : null,
    failedAt: initialStatus === 'Failed' ? now - randInt(0, 1200) : null,
    holder,
    accountNumber: maskedAccount,
    maskedAccount,
    ifsc: generateMaskedIfsc(),
    upiId: generateMaskedUpi(holder),
    proofSubmitted: initialStatus === 'Successful',
    utr: '',
    isSimulated: true,
    v: FEED_SCHEMA_VERSION,
  };
};

const createInitialFeed = () => {
  const initialCount = randInt(40, 52);
  const items = [];
  for (let i = 0; i < initialCount; i += 1) {
    const minM = Math.max(1, Math.floor((i / initialCount) * 13) + 1);
    const maxM = Math.min(15, minM + 1);
    let st = 'Pending';
    if (i === 1 || i === 4 || (i > 7 && i % 9 === 0)) {
      st = 'Processing';
    } else if (i === 2 || i === 12) {
      st = 'Successful';
    } else if (i === 6 || (i > 12 && i % 16 === 0)) {
      st = 'Failed';
    }
    const created = createFeedItem(items, st, [minM, maxM]);
    if (st === 'Processing') {
      created.processingAt = Date.now() - randInt(0, 22000);
    }
    items.push(created);
  }
  return items.sort((a, b) => new Date(b.date) - new Date(a.date));
};

// Local fallback snapshot if Redis is temporarily unavailable
let localFallbackFeed = createInitialFeed();
let engineStarted = false;
let subscriberStarted = false;
let subClientRef = null;
const sseClients = new Set();

export const registerPayoutFeedClient = (res) => {
  sseClients.add(res);
  if (!subscriberStarted) {
    setupRedisSubscriber();
  }
  return () => sseClients.delete(res);
};

const broadcastToLocalSseClients = (payloadStr) => {
  if (sseClients.size === 0) return;
  const frame = `event: payout-feed\ndata: ${payloadStr}\n\n`;
  for (const res of sseClients) {
    if (!res || res.writableEnded || res.destroyed) {
      sseClients.delete(res);
      continue;
    }
    try {
      res.write(frame);
      if (typeof res.flush === 'function') {
        res.flush();
      }
    } catch {
      sseClients.delete(res);
    }
  }
};

export const getLivePayoutFeed = async () => {
  try {
    if (redisClient?.isReady) {
      const raw = await redisClient.get(FEED_LIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed) &&
          parsed.length > 0 &&
          parsed[0]?.v === FEED_SCHEMA_VERSION
        ) {
          localFallbackFeed = parsed;
          return parsed;
        }
        // Upgrade older cached schema atomically
        const upgraded = createInitialFeed();
        await redisClient.set(FEED_LIST_KEY, JSON.stringify(upgraded), { EX: 3600 });
        localFallbackFeed = upgraded;
        return upgraded;
      }

      const seeded = createInitialFeed();
      const seededStr = JSON.stringify(seeded);
      const setOk = await redisClient.set(FEED_LIST_KEY, seededStr, {
        NX: true,
        EX: 3600,
      });
      if (setOk) {
        localFallbackFeed = seeded;
        return seeded;
      }

      const retryRaw = await redisClient.get(FEED_LIST_KEY);
      if (retryRaw) {
        const parsed = JSON.parse(retryRaw);
        if (Array.isArray(parsed)) {
          localFallbackFeed = parsed;
          return parsed;
        }
      }
    }
  } catch (err) {
    console.error('getLivePayoutFeed Redis fallback:', err.message);
  }
  return localFallbackFeed;
};

const mutateFeedStep = (current) => {
  const isValidSchema =
    Array.isArray(current) &&
    current.length >= MIN_FEED_SIZE &&
    current[0]?.v === FEED_SCHEMA_VERSION &&
    current.every((i) => i.status !== 'Expired');

  const baseList = isValidSchema ? [...current] : createInitialFeed();
  const now = Date.now();
  const fifteenMinsAgo = now - 15 * 60 * 1000;

  let next = [...baseList];

  // Wave queueTarget smoothly across 35..60 rows
  if (next.length >= queueTarget && queueTarget >= 49) {
    queueTarget = randInt(MIN_FEED_SIZE, 43);
  } else if (next.length <= queueTarget && queueTarget <= 43) {
    queueTarget = randInt(49, MAX_FEED_SIZE);
  } else if (Math.random() < 0.14) {
    queueTarget = randInt(MIN_FEED_SIZE, MAX_FEED_SIZE);
  }

  // 1. Auto-remove Paid (Successful) & Failed cards cleanly after ~3.2-3.4 seconds
  next = next.filter((item) => {
    if (item.status === 'Successful') {
      const paidAt = Number(item.paidAt || 0);
      return paidAt ? now - paidAt < PAID_REMOVE_AFTER_MS : false;
    }
    if (item.status === 'Failed') {
      const failedAt = Number(item.failedAt || 0);
      return failedAt ? now - failedAt < FAILED_REMOVE_AFTER_MS : false;
    }
    return true;
  });

  // 2. Remove stale >15m-old entry cleanly (up to 2 per tick if above minimum)
  for (let pass = 0; pass < 2 && next.length > MIN_FEED_SIZE; pass += 1) {
    const staleIdx = next.findIndex((item) => {
      const t = new Date(item.date).getTime();
      return Number.isNaN(t) || t < fifteenMinsAgo || t > now;
    });
    if (staleIdx === -1) break;
    next.splice(staleIdx, 1);
  }

  // 3. Resolve Processing cards -> ONLY Processing can become Successful (Paid ✓) or Failed!
  for (let i = 0; i < next.length; i += 1) {
    const item = next[i];
    if (item.status !== 'Processing') continue;
    const startedAt = Number(item.processingAt || 0);
    const waitMs = Math.max(MIN_PROCESSING_MS, Number(item.processingDurationMs || MIN_PROCESSING_MS));
    if (!startedAt || now - startedAt >= waitMs) {
      const isSuccess = Math.random() < 0.82;
      next[i] = {
        ...item,
        status: isSuccess ? 'Successful' : 'Failed',
        processingAt: null,
        processingDurationMs: null,
        paidAt: isSuccess ? now : null,
        failedAt: isSuccess ? null : now,
        proofSubmitted: isSuccess,
      };
    }
  }

  // 4. Move 1-2 Pending (or Failed retry) cards into Processing (weighting top visible cards!)
  const pendingIndexes = next
    .map((item, idx) => (item.status === 'Pending' ? idx : -1))
    .filter((idx) => idx !== -1);

  const pickWeightedPendingIndex = (excludeSet) => {
    const eligible = pendingIndexes.filter((idx) => !excludeSet.has(idx));
    if (eligible.length === 0) return -1;
    const top2 = eligible.filter((idx) => idx <= 1);
    if (top2.length > 0 && Math.random() < 0.72) {
      return pickRandom(top2);
    }
    const top6 = eligible.filter((idx) => idx <= 5);
    if (top6.length > 0 && Math.random() < 0.78) {
      return pickRandom(top6);
    }
    return pickRandom(eligible);
  };

  const processingCount = next.filter((i) => i.status === 'Processing').length;
  const draining = next.length > queueTarget;
  const toProcessCount =
    processingCount >= MAX_CONCURRENT_PROCESSING
      ? 0
      : processingCount < 5 || Math.random() < 0.48
        ? 1
        : 0;
  const pickedSet = new Set();

  for (let k = 0; k < toProcessCount; k += 1) {
    if (pendingIndexes.length - pickedSet.size <= 5) break;
    const idx = pickWeightedPendingIndex(pickedSet);
    if (idx === -1) break;
    pickedSet.add(idx);
    next[idx] = {
      ...next[idx],
      status: 'Processing',
      processingAt: now,
      processingDurationMs: randInt(MIN_PROCESSING_MS, MAX_PROCESSING_MS),
      paidAt: null,
      failedAt: null,
      proofSubmitted: false,
    };
  }

  // 5. Trim bottom older Pending/Failed rows smoothly when draining above queueTarget
  if (draining && next.length > MIN_FEED_SIZE && Math.random() < 0.65) {
    const trimIdx = next.findLastIndex(
      (i) => i.status === 'Failed' || i.status === 'Pending'
    );
    if (trimIdx !== -1 && next.length > MIN_FEED_SIZE) {
      next.splice(trimIdx, 1);
    }
  }

  // 6. Add 1-2 fresh Pending cards at top when growing or refreshing top rows
  const shouldGrow = next.length < queueTarget;
  const addCount =
    shouldGrow && next.length < queueTarget - 3
      ? randInt(1, 2)
      : shouldGrow || (!draining && next.length < MAX_FEED_SIZE && Math.random() < 0.68)
        ? 1
        : 0;

  for (let a = 0; a < addCount && next.length < MAX_FEED_SIZE; a += 1) {
    const newCard = createFeedItem(next, 'Pending', [1, 2]);
    newCard.date = new Date(now - randInt(32_000, 80_000)).toISOString();
    next.unshift(newCard);
  }

  // 7. Always guarantee between MIN_FEED_SIZE (35) and MAX_FEED_SIZE (60) rows
  while (next.length < MIN_FEED_SIZE) {
    const padCard = createFeedItem(next, 'Pending', [2, 14]);
    next.push(padCard);
  }

  return next.slice(0, MAX_FEED_SIZE);
};

const tryAcquireOrRenewLeaderLock = async () => {
  if (!redisClient?.isReady) return false;
  const acquired = await redisClient.set(FEED_LOCK_KEY, INSTANCE_ID, {
    NX: true,
    PX: 11000,
  });
  if (acquired) return true;

  const owner = await redisClient.get(FEED_LOCK_KEY);
  if (owner === INSTANCE_ID) {
    await redisClient.pExpire(FEED_LOCK_KEY, 11000);
    return true;
  }
  return false;
};

const setupRedisSubscriber = async () => {
  if (subscriberStarted || !redisClient) return;
  if (!redisClient.isReady) {
    setTimeout(setupRedisSubscriber, 1500).unref();
    return;
  }

  subscriberStarted = true;
  try {
    subClientRef = redisClient.duplicate();
    subClientRef.on('error', (err) => {
      console.error('PayoutFeed Redis Sub error:', err.message);
    });
    await subClientRef.connect();
    await subClientRef.subscribe(FEED_CHANNEL, (message) => {
      try {
        const parsed = JSON.parse(message);
        if (Array.isArray(parsed?.items)) {
          localFallbackFeed = parsed.items;
        }
      } catch {
        // ignore malformed pubsub frame
      }
      broadcastToLocalSseClients(message);
    });
  } catch (err) {
    subClientRef = null;
    subscriberStarted = false;
    console.error('PayoutFeed Redis subscriber setup failed:', err.message);
    setTimeout(setupRedisSubscriber, 3000).unref();
  }
};

export const startAppPayoutFeedEngine = () => {
  if (engineStarted) return;
  engineStarted = true;

  setupRedisSubscriber();

  const scheduleNextTick = () => {
    const delayMs = randInt(2500, 4200);
    const timer = setTimeout(async () => {
      try {
        if (redisClient?.isReady) {
          const isLeader = await tryAcquireOrRenewLeaderLock();
          if (isLeader) {
            const current = await getLivePayoutFeed();
            const updated = mutateFeedStep(current);
            const payload = JSON.stringify({
              items: updated,
              updatedAt: Date.now(),
            });
            await Promise.all([
              redisClient.set(FEED_LIST_KEY, JSON.stringify(updated), { EX: 3600 }),
              redisClient.publish(FEED_CHANNEL, payload),
            ]);
          }
        }
      } catch (err) {
        console.error('PayoutFeed tick error:', err.message);
      } finally {
        scheduleNextTick();
      }
    }, delayMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  };

  scheduleNextTick();
};
