import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import {
  analyzeDisasterImageryWithGemini,
} from './src/server/ai/geminiClient.ts';
import {
  computeDeterministicAllocations,
  generateIntelligenceReportWithGemini,
  runMultiAgentOrchestration,
} from './src/server/ai/agentOrchestrator.ts';
import {
  DISASTER_SCENARIOS,
  getScenarioById,
} from './src/server/data/missionStore.ts';
import {
  buildDetectionsCsv,
  buildGeoJsonFeatureCollection,
  evaluateGeoreferenceAccuracy,
  planOptimalRescueRoute,
  projectPixelToWorld,
} from './src/server/geospatial/georeference.ts';
import {
  ALLOWED_IMAGE_MIMES,
  MAX_VIDEO_BYTES,
  matchesMagicBytes,
  validateMediaUpload,
  validateTelemetryBounds,
} from './src/server/security/uploadValidation.ts';
import type { GroundControlPoint, UavTelemetry } from './src/shared/types.ts';

const WORKSPACE_ROOT = process.cwd();
const ASSETS_IMAGES_DIR = path.resolve(WORKSPACE_ROOT, 'src', 'assets', 'images');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VIDEO_BYTES,
    files: 1,
  },
});

function parseTelemetryPayload(raw: unknown): UavTelemetry {
  const obj = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Record<string, unknown>;
  const telemetry: UavTelemetry = {
    centerLat: Number(obj?.centerLat ?? 29.7355),
    centerLng: Number(obj?.centerLng ?? -95.015),
    altitudeM: Number(obj?.altitudeM ?? 350),
    fovDeg: Number(obj?.fovDeg ?? 76),
    headingDeg: Number(obj?.headingDeg ?? 0),
    pitchDeg: Number(obj?.pitchDeg ?? 0),
    imageWidth: Math.max(64, Math.min(8192, Number(obj?.imageWidth ?? 1408))),
    imageHeight: Math.max(64, Math.min(8192, Number(obj?.imageHeight ?? 768))),
    sensorName: String(obj?.sensorName ?? 'Uploaded UAV Sensor').slice(0, 64),
  };
  const check = validateTelemetryBounds(telemetry);
  if (!check.valid) {
    throw new Error(check.error);
  }
  return telemetry;
}

export function createApiApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Vanguard EO Disaster Intelligence API',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/scenarios', (_req, res) => {
    res.json({ scenarios: DISASTER_SCENARIOS });
  });

  app.get('/api/scenarios/:id', (req, res) => {
    const scenario = getScenarioById(req.params.id);
    if (!scenario) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }
    res.json({ scenario });
  });

  app.post('/api/georeference', (req, res) => {
    try {
      const telemetry = parseTelemetryPayload(req.body?.telemetry);
      const gcps = Array.isArray(req.body?.gcps)
        ? (req.body.gcps as GroundControlPoint[])
        : [];
      const audit = evaluateGeoreferenceAccuracy(gcps, telemetry);

      const pixelPoints = Array.isArray(req.body?.pixelPoints)
        ? req.body.pixelPoints
        : [];
      const projectedPoints = pixelPoints.map((pt: { x: number; y: number }) =>
        projectPixelToWorld(Number(pt.x), Number(pt.y), telemetry),
      );

      res.json({ audit, projectedPoints });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid georeference payload.',
      });
    }
  });

  app.post('/api/detect/upload', (req, res) => {
    upload.single('file')(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({
          error:
            uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
              ? 'File exceeds maximum allowed size (45 MB).'
              : uploadErr.message,
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No media file attached under field "file".' });
        return;
      }

      const validation = validateMediaUpload({
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
        buffer: req.file.buffer,
      });

      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      let telemetry: UavTelemetry;
      try {
        telemetry = parseTelemetryPayload(req.body?.telemetry);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid UAV telemetry parameters.',
        });
        return;
      }

      if (validation.mediaKind === 'video') {
        res.json({
          mediaKind: 'video',
          filename: validation.sanitizedFilename,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          telemetry,
          message:
            'Video validated safely. Proceed with frame-level keyframe extraction for annotated video generation.',
        });
        return;
      }

      try {
        const base64 = req.file.buffer.toString('base64');
        const result = await analyzeDisasterImageryWithGemini({
          imageBase64: base64,
          mimeType: req.file.mimetype,
          telemetry,
          gcps: [],
        });
        res.json({
          mediaKind: 'image',
          filename: validation.sanitizedFilename,
          ...result,
        });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'AI vision inference failed. Verify GEMINI_API_KEY configuration.',
        });
      }
    });
  });

  app.post('/api/detect/frame', async (req, res) => {
    try {
      const { imageBase64, mimeType, telemetry: rawTelemetry, frameIndex } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || !imageBase64.length) {
        res.status(400).json({ error: 'imageBase64 is required.' });
        return;
      }
      if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported frame MIME type.' });
        return;
      }

      const buffer = Buffer.from(imageBase64, 'base64');
      if (buffer.length > 10 * 1024 * 1024 || !matchesMagicBytes(buffer, mimeType)) {
        res.status(400).json({ error: 'Invalid or oversized frame image data.' });
        return;
      }

      const telemetry = parseTelemetryPayload(rawTelemetry);
      const result = await analyzeDisasterImageryWithGemini({
        imageBase64,
        mimeType,
        telemetry,
        gcps: [],
        frameIndex: typeof frameIndex === 'number' ? frameIndex : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(err instanceof SyntaxError ? 400 : 502).json({
        error: err instanceof Error ? err.message : 'Frame analysis failed.',
      });
    }
  });

  app.post('/api/detect/sample', async (req, res) => {
    try {
      const scenarioId = String(req.body?.scenarioId ?? 'sector-7-cyclone');
      const scenario = getScenarioById(scenarioId);
      if (!scenario) {
        res.status(404).json({ error: 'Scenario not found.' });
        return;
      }

      const sampleRel = String(req.body?.imageUrl ?? scenario.sampleUavUrl);
      const basename = path.basename(sampleRel);
      const resolvedPath = path.resolve(ASSETS_IMAGES_DIR, basename);

      if (!resolvedPath.startsWith(ASSETS_IMAGES_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid sample asset path.' });
        return;
      }

      const fileBuffer = await fs.readFile(resolvedPath);
      const telemetry = req.body?.telemetry
        ? parseTelemetryPayload(req.body.telemetry)
        : scenario.uavTelemetry;

      const result = await analyzeDisasterImageryWithGemini({
        imageBase64: fileBuffer.toString('base64'),
        mimeType: 'image/jpeg',
        telemetry,
        gcps: scenario.gcps,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Sample analysis failed.',
      });
    }
  });

  app.post('/api/agents/orchestrate', async (req, res) => {
    try {
      const scenarioId = String(req.body?.scenarioId ?? '');
      const scenario = getScenarioById(scenarioId);
      if (!scenario) {
        res.status(404).json({ error: 'Scenario not found.' });
        return;
      }
      const orchestration = await runMultiAgentOrchestration(scenario);
      res.json(orchestration);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Agent orchestration failed.',
      });
    }
  });

  app.post('/api/rescue/optimize', (req, res) => {
    const scenarioId = String(req.body?.scenarioId ?? '');
    const scenario = getScenarioById(scenarioId);
    if (!scenario) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }

    const allocations = computeDeterministicAllocations(scenario);
    const hazardPoints = scenario.detections
      .filter((d) => d.severity === 'CRITICAL' || d.category === 'damaged_bridge')
      .map((d) => ({ name: d.label, point: d.worldCoords }));

    const routes = scenario.routes.map((r) => {
      const start = r.waypoints[0];
      const end = r.waypoints[r.waypoints.length - 1];
      const optimized = planOptimalRescueRoute(start, end, hazardPoints, 250);
      return {
        ...r,
        waypoints: optimized.waypoints,
        distanceKm: optimized.distanceKm,
        etaMinutes: optimized.etaMinutes,
        avoidsHazards: optimized.avoided,
        status: optimized.avoided.length > 0 ? ('REROUTED' as const) : ('CLEAR' as const),
      };
    });

    res.json({ allocations, routes });
  });

  app.post('/api/reports/generate', async (req, res) => {
    try {
      const scenarioId = String(req.body?.scenarioId ?? '');
      const scenario = getScenarioById(scenarioId);
      if (!scenario) {
        res.status(404).json({ error: 'Scenario not found.' });
        return;
      }
      const report = await generateIntelligenceReportWithGemini(scenario);
      res.json({ report });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Report generation failed.',
      });
    }
  });

  app.get('/api/export/geojson', (req, res) => {
    const scenarioId = String(req.query.scenarioId ?? 'sector-7-cyclone');
    const scenario = getScenarioById(scenarioId);
    if (!scenario) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }

    const geojson = buildGeoJsonFeatureCollection({
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      zones: scenario.zones,
      detections: scenario.detections,
      infrastructure: scenario.infrastructure,
      routes: scenario.routes,
    });

    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${scenario.id}_intelligence.geojson"`,
    );
    res.send(JSON.stringify(geojson, null, 2));
  });

  app.get('/api/export/csv', (req, res) => {
    const scenarioId = String(req.query.scenarioId ?? 'sector-7-cyclone');
    const scenario = getScenarioById(scenarioId);
    if (!scenario) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }

    const csv = buildDetectionsCsv(scenario.detections, scenario.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${scenario.id}_detections.csv"`,
    );
    res.send(csv);
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Vanguard EO Command Centre listening on http://0.0.0.0:${port}`);
  });
}

const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
if (!isTestEnv) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
