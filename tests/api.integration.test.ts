import type { AddressInfo } from 'node:net';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../server.ts';

let server: http.Server;
let baseUrl = '';

beforeAll(async () => {
  const app = createApiApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => {
    server.once('listening', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('Vanguard EO Backend API Integration Tests', () => {
  it('GET /api/health returns healthy operational status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
  });

  it('GET /api/scenarios returns scenarios and 404 on unknown ID', async () => {
    const res = await fetch(`${baseUrl}/api/scenarios`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.scenarios.length).toBeGreaterThanOrEqual(2);

    const missing = await fetch(`${baseUrl}/api/scenarios/non-existent`);
    expect(missing.status).toBe(404);
  });

  it('POST /api/georeference projects pixels and validates 400 on invalid coordinates', async () => {
    const validRes = await fetch(`${baseUrl}/api/georeference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telemetry: {
          centerLat: 29.7355,
          centerLng: -95.015,
          altitudeM: 420,
          fovDeg: 78,
          headingDeg: 14,
          pitchDeg: 4,
          imageWidth: 1408,
          imageHeight: 768,
        },
        pixelPoints: [{ x: 704, y: 384 }],
      }),
    });
    expect(validRes.status).toBe(200);
    const validBody = await validRes.json();
    expect(validBody.audit.passesTenMeterTarget).toBe(true);
    expect(validBody.projectedPoints[0].lat).toBeCloseTo(29.7355, 4);

    const badRes = await fetch(`${baseUrl}/api/georeference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telemetry: { centerLat: 999, centerLng: 0, altitudeM: 300, fovDeg: 75 },
      }),
    });
    expect(badRes.status).toBe(400);
  });

  it('POST /api/detect/upload accepts valid WebM video metadata and rejects spoofed/invalid uploads', async () => {
    // Reject spoofed JPEG upload
    const badForm = new FormData();
    badForm.append(
      'file',
      new Blob(['malicious-script-bytes'], { type: 'image/jpeg' }),
      'evil.jpg',
    );
    const badRes = await fetch(`${baseUrl}/api/detect/upload`, {
      method: 'POST',
      body: badForm,
    });
    expect(badRes.status).toBe(400);

    // Accept valid WebM EBML header video upload
    const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01]);
    const goodVideoForm = new FormData();
    goodVideoForm.append('file', new Blob([webmBytes], { type: 'video/webm' }), 'uav_pass.webm');
    goodVideoForm.append(
      'telemetry',
      JSON.stringify({ centerLat: 29.7355, centerLng: -95.015, altitudeM: 350, fovDeg: 76 }),
    );
    const videoRes = await fetch(`${baseUrl}/api/detect/upload`, {
      method: 'POST',
      body: goodVideoForm,
    });
    expect(videoRes.status).toBe(200);
    const videoBody = await videoRes.json();
    expect(videoBody.mediaKind).toBe('video');
    expect(videoBody.filename).toBe('uav_pass.webm');
  });

  it('POST /api/detect/frame rejects malformed base64 and unsupported MIME types', async () => {
    const res = await fetch(`${baseUrl}/api/detect/frame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: 'bm90LWEtanBlZw==',
        mimeType: 'image/jpeg',
        telemetry: { centerLat: 29.73, centerLng: -95.01, altitudeM: 300, fovDeg: 75 },
      }),
    });
    expect(res.status).toBe(400);
  });

  it('POST /api/rescue/optimize returns prioritized allocations and hazard-bypass routes', async () => {
    const res = await fetch(`${baseUrl}/api/rescue/optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'sector-7-cyclone' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.allocations.length).toBeGreaterThan(0);
    expect(body.routes.length).toBeGreaterThan(0);
  });

  it('GET /api/export/geojson and /api/export/csv return downloadable GIS files', async () => {
    const geoRes = await fetch(`${baseUrl}/api/export/geojson?scenarioId=sector-7-cyclone`);
    expect(geoRes.status).toBe(200);
    expect(geoRes.headers.get('content-type')).toContain('application/geo+json');
    const geo = await geoRes.json();
    expect(geo.type).toBe('FeatureCollection');

    const csvRes = await fetch(`${baseUrl}/api/export/csv?scenarioId=sector-7-cyclone`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('latitude,longitude');
  });

  it('POST /api/agents/orchestrate and /api/reports/generate validate missing scenario IDs cleanly', async () => {
    const resAgent = await fetch(`${baseUrl}/api/agents/orchestrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'does-not-exist' }),
    });
    expect(resAgent.status).toBe(404);

    const resReport = await fetch(`${baseUrl}/api/reports/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'does-not-exist' }),
    });
    expect(resReport.status).toBe(404);
  });
});
