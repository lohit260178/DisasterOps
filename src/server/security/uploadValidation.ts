import path from 'node:path';

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 45 * 1024 * 1024; // 45 MB

export interface FileValidationResult {
  valid: boolean;
  mediaKind?: 'image' | 'video';
  sanitizedFilename?: string;
  error?: string;
}

/**
 * Strips directory components and unsafe characters from uploaded filenames.
 */
export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'upload');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.slice(0, 120) || 'asset';
}

/**
 * Inspects leading file magic bytes to verify actual file format matches declared MIME type.
 */
export function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    const riff = buffer.subarray(0, 4).toString('ascii') === 'RIFF';
    const webp = buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    return riff && webp;
  }

  if (mimeType === 'video/mp4') {
    // ISO Base Media File Format: 'ftyp' box typically at bytes 4..8
    return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  }

  if (mimeType === 'video/webm') {
    // EBML header: 1A 45 DF A3
    return (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    );
  }

  return false;
}

/**
 * Validates uploaded imagery/video buffer against MIME allowlist, size limit, and magic bytes.
 */
export function validateMediaUpload(params: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): FileValidationResult {
  const { originalname, mimetype, size, buffer } = params;

  if (!mimetype || typeof mimetype !== 'string') {
    return { valid: false, error: 'Missing media MIME type.' };
  }

  const isImage = ALLOWED_IMAGE_MIMES.has(mimetype);
  const isVideo = ALLOWED_VIDEO_MIMES.has(mimetype);

  if (!isImage && !isVideo) {
    return {
      valid: false,
      error: `Unsupported file format (${mimetype}). Allowed: JPEG, PNG, WEBP, MP4, WEBM.`,
    };
  }

  if (size <= 0 || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }

  const maxAllowed = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (size > maxAllowed) {
    const limitMb = Math.round(maxAllowed / (1024 * 1024));
    return {
      valid: false,
      error: `File exceeds ${limitMb} MB limit for ${isImage ? 'images' : 'videos'}.`,
    };
  }

  if (!matchesMagicBytes(buffer, mimetype)) {
    return {
      valid: false,
      error: `File signature does not match declared type (${mimetype}). Upload rejected.`,
    };
  }

  return {
    valid: true,
    mediaKind: isImage ? 'image' : 'video',
    sanitizedFilename: sanitizeFilename(originalname),
  };
}

/**
 * Validates numeric UAV telemetry fields within safe physical ranges.
 */
export function validateTelemetryBounds(input: {
  centerLat: number;
  centerLng: number;
  altitudeM: number;
  fovDeg: number;
  headingDeg: number;
  pitchDeg: number;
}): { valid: boolean; error?: string } {
  if (
    !Number.isFinite(input.centerLat) ||
    input.centerLat < -90 ||
    input.centerLat > 90
  ) {
    return { valid: false, error: 'Center latitude must be between -90 and 90.' };
  }
  if (
    !Number.isFinite(input.centerLng) ||
    input.centerLng < -180 ||
    input.centerLng > 180
  ) {
    return { valid: false, error: 'Center longitude must be between -180 and 180.' };
  }
  if (
    !Number.isFinite(input.altitudeM) ||
    input.altitudeM < 10 ||
    input.altitudeM > 25000
  ) {
    return { valid: false, error: 'Altitude must be between 10m and 25,000m.' };
  }
  if (!Number.isFinite(input.fovDeg) || input.fovDeg < 10 || input.fovDeg > 140) {
    return { valid: false, error: 'Field of view must be between 10 and 140 degrees.' };
  }
  return { valid: true };
}
