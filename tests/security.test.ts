import { describe, expect, it } from 'vitest';
import {
  matchesMagicBytes,
  sanitizeFilename,
  validateMediaUpload,
  validateTelemetryBounds,
} from '../src/server/security/uploadValidation.ts';

describe('Security & Upload Validation Controls', () => {
  it('sanitizes filenames against path traversal and special characters', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('../uploads/my drone scan (1).jpg')).toBe('my_drone_scan__1_.jpg');
  });

  it('accepts genuine JPEG, PNG, and WEBM magic-byte signatures', () => {
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);

    expect(matchesMagicBytes(jpegHeader, 'image/jpeg')).toBe(true);
    expect(matchesMagicBytes(pngHeader, 'image/png')).toBe(true);
    expect(matchesMagicBytes(webmHeader, 'video/webm')).toBe(true);
  });

  it('rejects spoofed MIME types where file bytes do not match signature', () => {
    const textBytes = Buffer.from('#!/bin/bash\nrm -rf /');
    const result = validateMediaUpload({
      originalname: 'shell.jpg',
      mimetype: 'image/jpeg',
      size: textBytes.length,
      buffer: textBytes,
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('signature');
  });

  it('rejects unsupported MIME formats and oversized image uploads', () => {
    const htmlRes = validateMediaUpload({
      originalname: 'payload.html',
      mimetype: 'text/html',
      size: 64,
      buffer: Buffer.from('<html><script>alert(1)</script></html>'),
    });
    expect(htmlRes.valid).toBe(false);

    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const bigRes = validateMediaUpload({
      originalname: 'huge.jpg',
      mimetype: 'image/jpeg',
      size: 12 * 1024 * 1024,
      buffer: jpegHeader,
    });
    expect(bigRes.valid).toBe(false);
    expect(bigRes.error).toContain('limit');
  });

  it('rejects out-of-range UAV telemetry coordinates', () => {
    expect(
      validateTelemetryBounds({
        centerLat: 120,
        centerLng: 0,
        altitudeM: 300,
        fovDeg: 75,
        headingDeg: 0,
        pitchDeg: 0,
      }).valid,
    ).toBe(false);

    expect(
      validateTelemetryBounds({
        centerLat: 29.73,
        centerLng: -95.01,
        altitudeM: 300,
        fovDeg: 75,
        headingDeg: 0,
        pitchDeg: 0,
      }).valid,
    ).toBe(true);
  });
});
