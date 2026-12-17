import fs from 'fs';
import formidable from 'formidable';
import path from 'path';
import { Writable } from 'stream';
import { fileURLToPath } from 'url';

const __uploadDirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_RECEIPTS_DIR = path.resolve(__uploadDirname, '../uploads/receipts');

const REMOTE_ALLOWED_IMAGE_EXT = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.bmp',
  '.tiff',
  '.tif',
]);
const REMOTE_ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/tiff',
]);
const DEFAULT_USDT_PHP_UPLOAD_URL = 'https://image.payonixtech.com/app/usdtapp/imgupload.php';

export const parseAppMultipartInMemory = (req, fileFieldName = 'receipt') =>
  new Promise((resolve, reject) => {
    const fileBuffers = new Map();

    const form = formidable({
      maxFileSize: 10 * 1024 * 1024, // 10MB
      maxFiles: 1,
      keepExtensions: true,
      allowEmptyFiles: false,
      fileWriteStreamHandler: (file) => {
        const chunks = [];
        fileBuffers.set(file, chunks);
        return new Writable({
          write(chunk, _encoding, callback) {
            chunks.push(chunk);
            callback();
          },
        });
      },
    });

    form.parse(req, (err, fields, files) => {
      if (err) {
        fileBuffers.clear();
        return reject(new Error(err?.message || 'Invalid multipart upload payload'));
      }

      const normalizedFields = {};
      for (const [key, val] of Object.entries(fields || {})) {
        normalizedFields[key] = Array.isArray(val) ? val[0] : val;
      }

      const uploaded = files?.[fileFieldName];
      const file = Array.isArray(uploaded) ? uploaded[0] : uploaded;

      if (!file) {
        fileBuffers.clear();
        return resolve({ fields: normalizedFields, file: null });
      }

      const chunks = fileBuffers.get(file) || [];
      fileBuffers.clear();

      const buffer = Buffer.concat(chunks);
      const originalFilename = file.originalFilename || `receipt-${Date.now()}.png`;
      const ext = path.extname(originalFilename).toLowerCase();
      const mimetype = (file.mimetype || '').toLowerCase();

      const hasAllowedExt = ext && REMOTE_ALLOWED_IMAGE_EXT.has(ext);
      const hasAllowedMime = mimetype && REMOTE_ALLOWED_MIME.has(mimetype);
      if (!hasAllowedExt && !hasAllowedMime) {
        return reject(new Error('Only valid image files (JPG, PNG, WEBP, GIF, AVIF) are allowed'));
      }

      if (!buffer.length) {
        return reject(new Error('Uploaded image file is empty'));
      }

      return resolve({
        fields: normalizedFields,
        file: {
          buffer,
          filename: originalFilename,
          mimetype: mimetype || 'image/png',
          size: buffer.length,
        },
      });
    });
  });

export const uploadImageToPhpServer = async (file, options = {}) => {
  const uploadUrl =
    (typeof options === 'string' ? options : options?.uploadUrl) ||
    process.env.USDT_IMAGE_UPLOAD_URL ||
    DEFAULT_USDT_PHP_UPLOAD_URL;
  const oldUrl = typeof options === 'object' ? String(options?.oldUrl || '').trim() : '';

  if (!file?.buffer?.length) {
    throw new Error('Payment receipt screenshot is required');
  }

  const formData = new FormData();
  const blob = new Blob([file.buffer], { type: file.mimetype || 'application/octet-stream' });
  formData.append('image', blob, file.filename || `receipt-${Date.now()}.png`);
  if (oldUrl) {
    formData.append('oldUrl', oldUrl);
  }

  let response;
  let payload;
  try {
    response = await fetch(uploadUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(20000),
    });
    payload = await response.json().catch(() => null);
  } catch (err) {
    console.warn('Remote image upload unreachable, saving locally:', err.message);
  }

  if (response?.ok && payload?.success && payload?.url) {
    return String(payload.url);
  }

  // Fallback to local /uploads/receipts so screenshots always display cleanly in Admin Panel
  fs.mkdirSync(LOCAL_RECEIPTS_DIR, { recursive: true });
  const safeExt = path.extname(file.filename || '.png') || '.png';
  const localName = `usdt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`;
  fs.writeFileSync(path.join(LOCAL_RECEIPTS_DIR, localName), file.buffer);
  return `/uploads/receipts/${localName}`;
};

const resolveDeleteEndpoint = (imageUrl, fallbackUploadUrl) => {
  if (imageUrl.includes('/app/usdtapp/')) {
    return 'https://image.payonixtech.com/app/usdtapp/imgupload.php';
  }
  if (imageUrl.includes('/app/payonixpay/')) {
    return 'https://image.payonixtech.com/app/payonixpay/imgupload.php';
  }
  return fallbackUploadUrl;
};

export const deleteImageFromPhpServer = async (
  imageUrl,
  uploadUrl = process.env.USDT_IMAGE_UPLOAD_URL || DEFAULT_USDT_PHP_UPLOAD_URL
) => {
  if (!imageUrl || typeof imageUrl !== 'string' || !imageUrl.startsWith('http')) {
    return { ok: false, deleted: false };
  }
  const targetEndpoint = resolveDeleteEndpoint(imageUrl, uploadUrl);
  try {
    const formData = new FormData();
    formData.append('action', 'delete');
    formData.append('url', imageUrl);
    const res = await fetch(targetEndpoint, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn('PHP image delete HTTP error:', res.status, data?.message || '');
      return { ok: false, deleted: false };
    }
    return { ok: true, deleted: Boolean(data?.deleted) };
  } catch (err) {
    console.warn('PHP image delete failed:', err?.message || err);
    return { ok: false, deleted: false };
  }
};

export const getFieldValue = (field) => (Array.isArray(field) ? field[0] : field);
