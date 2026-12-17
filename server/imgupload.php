<?php

/**
 * USDT App - Universal Image Upload API
 *
 * API:
 * https://image.payonixtech.com/app/usdtapp/imgupload.php
 *
 * Upload directory:
 * /www/wwwroot/image.payonixtech.com/app/usdtapp/uploads/
 *
 * Public URL:
 * https://image.payonixtech.com/app/usdtapp/uploads/
 *
 * CORS: All websites allowed.
 * Only valid image files accepted.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
header('Access-Control-Max-Age: 86400');
header('Vary: Origin');

// CORS preflight.
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}

// JSON response.
function respond(int $status, array $data): never
{
  http_response_code($status);

  echo json_encode(
    $data,
    JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
  );

  exit;
}

// POST only.
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  header('Allow: POST, OPTIONS');

  respond(405, [
    'success' => false,
    'message' => 'Only POST requests are allowed.'
  ]);
}

// Configuration.
$uploadDir = '/www/wwwroot/image.payonixtech.com/app/usdtapp/uploads/';
$publicBaseUrl = 'https://image.payonixtech.com/app/usdtapp/uploads/';

$maxFileSize = 10 * 1024 * 1024; // 10 MB

// Supported image MIME types.
$allowedMimeTypes = [
  'image/jpeg' => 'jpg',
  'image/png'  => 'png',
  'image/webp' => 'webp',
  'image/gif'  => 'gif',
  'image/avif' => 'avif',
  'image/bmp'  => 'bmp',
  'image/x-ms-bmp' => 'bmp',
  'image/tiff' => 'tiff'
];

// Helper: safely delete an existing generated upload file inside $uploadDir.
function deleteUploadedImageByReference(string $uploadDir, string $reference, string $excludeFileName = ''): bool
{
  $trimmed = trim($reference);
  if ($trimmed === '') {
    return false;
  }

  $parsedPath = parse_url($trimmed, PHP_URL_PATH);
  $candidateName = basename((string) ($parsedPath !== false && $parsedPath !== null ? $parsedPath : $trimmed));

  if (
    $candidateName === '' ||
    $candidateName === $excludeFileName ||
    !preg_match('/^[a-f0-9]{32}\.(jpg|jpeg|png|webp|gif|avif|bmp|tiff)$/i', $candidateName)
  ) {
    return false;
  }

  $realUploadDir = realpath($uploadDir);
  if ($realUploadDir === false) {
    return false;
  }

  $targetPath = $realUploadDir . DIRECTORY_SEPARATOR . $candidateName;
  if (!is_file($targetPath)) {
    return false;
  }

  return @unlink($targetPath);
}

// Rollback / explicit cleanup action for orphaned or deleted uploads.
$rawInput = '';
$jsonBody = [];
if (stripos((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== false) {
  $rawInput = (string) file_get_contents('php://input');
  $decodedJson = json_decode($rawInput, true);
  if (is_array($decodedJson)) {
    $jsonBody = $decodedJson;
  }
}

$requestAction = strtolower(trim((string) ($_POST['action'] ?? $_REQUEST['action'] ?? $jsonBody['action'] ?? '')));
if ($requestAction === 'delete') {
  $targetRef = (string) (
    $_POST['url'] ??
    $_POST['oldUrl'] ??
    $_POST['filename'] ??
    $_REQUEST['url'] ??
    $jsonBody['url'] ??
    $jsonBody['oldUrl'] ??
    $jsonBody['filename'] ??
    ''
  );
  $deleted = deleteUploadedImageByReference($uploadDir, $targetRef);
  respond(200, [
    'success' => true,
    'deleted' => $deleted,
    'message' => $deleted ? 'Image deleted from server.' : 'No matching uploaded image found.'
  ]);
}

// Check image field.
if (!isset($_FILES['image'])) {
  respond(400, [
    'success' => false,
    'message' => 'Image is required. Use FormData field: image.'
  ]);
}

$file = $_FILES['image'];

// Reject multiple files.
if (is_array($file['error'])) {
  respond(400, [
    'success' => false,
    'message' => 'Only one image can be uploaded at a time.'
  ]);
}

// Upload errors.
if ($file['error'] !== UPLOAD_ERR_OK) {

  $errors = [
    UPLOAD_ERR_INI_SIZE => 'File exceeds server upload limit.',
    UPLOAD_ERR_FORM_SIZE => 'File exceeds permitted size.',
    UPLOAD_ERR_PARTIAL => 'Upload was incomplete.',
    UPLOAD_ERR_NO_FILE => 'No image selected.',
    UPLOAD_ERR_NO_TMP_DIR => 'Temporary directory missing.',
    UPLOAD_ERR_CANT_WRITE => 'Server could not write file.',
    UPLOAD_ERR_EXTENSION => 'Upload blocked by PHP extension.'
  ];

  respond(400, [
    'success' => false,
    'message' => $errors[$file['error']] ?? 'Upload failed.'
  ]);
}

// Validate uploaded file.
if (
  empty($file['tmp_name']) ||
  !is_uploaded_file($file['tmp_name']) ||
  !is_file($file['tmp_name'])
) {
  respond(400, [
    'success' => false,
    'message' => 'Invalid uploaded file.'
  ]);
}

// File size.
if ($file['size'] <= 0 || $file['size'] > $maxFileSize) {
  respond(413, [
    'success' => false,
    'message' => 'Maximum image size is 10 MB.'
  ]);
}

// Verify actual image content first (works even without PHP fileinfo extension).
$imageInfo = @getimagesize($file['tmp_name']);

if ($imageInfo === false || empty($imageInfo['mime'])) {
  respond(415, [
    'success' => false,
    'message' => 'Invalid or corrupted image file.'
  ]);
}

// Detect real MIME type using finfo when available, otherwise use getimagesize MIME.
$mimeType = $imageInfo['mime'];
if (class_exists('finfo')) {
  $finfo = new finfo(FILEINFO_MIME_TYPE);
  $detectedMime = $finfo->file($file['tmp_name']);
  if ($detectedMime !== $mimeType) {
    respond(415, [
      'success' => false,
      'message' => 'Invalid or corrupted image file.'
    ]);
  }
  $mimeType = $detectedMime;
}

// Reject non-image files.
if (!isset($allowedMimeTypes[$mimeType])) {
  respond(415, [
    'success' => false,
    'message' => 'Only JPEG, PNG, WebP, GIF, AVIF, BMP and TIFF images are allowed.'
  ]);
}

// Maximum image dimensions.
$maxPixels = 40000000;

if (
  $imageInfo[0] <= 0 ||
  $imageInfo[1] <= 0 ||
  ($imageInfo[0] * $imageInfo[1]) > $maxPixels
) {
  respond(413, [
    'success' => false,
    'message' => 'Image dimensions are too large.'
  ]);
}

// Create upload directory.
if (!is_dir($uploadDir)) {
  if (!mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
    respond(500, [
      'success' => false,
      'message' => 'Could not create upload directory.'
    ]);
  }
}

// Check directory permissions.
if (!is_writable($uploadDir)) {
  respond(500, [
    'success' => false,
    'message' => 'Upload directory is not writable.'
  ]);
}

// Generate unique filename.
$extension = $allowedMimeTypes[$mimeType];
$newFileName = bin2hex(random_bytes(16)) . '.' . $extension;

$destination = $uploadDir . $newFileName;

// Move uploaded image.
if (!move_uploaded_file($file['tmp_name'], $destination)) {
  respond(500, [
    'success' => false,
    'message' => 'Failed to save image.'
  ]);
}

// File permissions.
@chmod($destination, 0644);

// Delete old image if replacing an existing one so zero junk files remain.
$oldRef = (string) ($_POST['oldUrl'] ?? $_POST['old_url'] ?? $_POST['oldFilename'] ?? '');
$oldDeleted = deleteUploadedImageByReference($uploadDir, $oldRef, $newFileName);

// Public image URL.
$imageUrl = $publicBaseUrl . $newFileName;

// Success.
respond(201, [
  'success' => true,
  'message' => 'Image uploaded successfully.',
  'filename' => $newFileName,
  'mimeType' => $mimeType,
  'size' => filesize($destination),
  'width' => $imageInfo[0],
  'height' => $imageInfo[1],
  'oldDeleted' => $oldDeleted,
  'url' => $imageUrl
]);
?>
