# Vanguard EO — Agentic AI Disaster Assessment & Emergency Command Centre

Vanguard EO is a full-stack aerospace disaster intelligence and emergency operations platform integrating multi-temporal satellite and UAV imagery, Gemini Vision object detection, real-world WGS84 photogrammetric georeferencing (verified against the 10-metre RMSE target), a six-agent collaborative intelligence workflow, dynamic rescue corridor routing, and downloadable GIS/SitRep exports.

## Architecture Overview

- **Frontend (`src/components/`)**: Modular React 19 + TypeScript + Tailwind CSS v4 aerospace console featuring 7 specialized modules:
  1. `MissionControlView` — Multi-temporal pre/post satellite comparison scrubber, 10m georeferencing calibration gauge, KPI strip, and sector triage matrix.
  2. `IntelligenceMapView` — Interactive Leaflet geospatial map with toggleable GIS layers (affected zones, detections, hospitals/shelters, rescue routes, 10m GCP error buffers) and feature telemetry inspector.
  3. `AgentNetworkView` — Animated 6-agent topology (`Ingest`, `Vision`, `Georeferencing`, `Risk & Triage`, `Rescue Routing`, `SitRep Synthesis`) with live server-side orchestration.
  4. `RiskHeatmapView` — Spatial risk intensity contours, severity filtering, and multi-temporal escalation chart.
  5. `DetectionLabView` — Secure image/video upload, UAV camera telemetry calibration, bounding-box inference, 10m RMSE audit, and real client-side annotated `.webm` video generation.
  6. `RescuePlanningView` — Resource inventory assignment, shelter/hospital capacity tracking, and hazard-avoiding route optimizer.
  7. `IntelligenceReportView` — Gemini-synthesized Situation Report (SitRep) with damage breakdown, embedded vector snapshot, GeoJSON/CSV/JSON exports, and print-to-PDF support.
- **Backend (`server.ts`, `src/server/`)**:
  - `src/server/ai/geminiClient.ts` — Server-side `@google/genai` (`gemini-4-hydrogen`) multimodal inference with SHA-256 TTL caching and exponential backoff.
  - `src/server/ai/agentOrchestrator.ts` — Six-agent orchestration, deterministic constraint resource allocation, and SitRep synthesis.
  - `src/server/geospatial/georeference.ts` — Pinhole/nadir-tilted pixel-to-WGS84 projection, GSD computation, GCP RMSE verification against the 10-metre target, hazard-bypass routing, and RFC 7946 GeoJSON / RFC 4180 CSV builders.
  - `src/server/security/uploadValidation.ts` — Magic-byte signature verification, MIME allowlisting (`JPEG`, `PNG`, `WEBP`, `MP4`, `WEBM`), size caps, filename sanitization, and telemetry bounds validation.

## Setup & Commands

```bash
npm install
npm run dev      # Starts Express + Vite dev server on port 3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run test     # Runs Vitest unit & API integration suite
npm run build    # Production Vite build
npm start        # Runs production server (node server.ts)
```

Set `GEMINI_API_KEY` in the runtime environment (configured automatically via Settings > Secrets in AI Studio). Never store secrets in frontend code.

## Security & Verification

- API keys remain strictly server-side (`process.env.GEMINI_API_KEY`).
- Uploaded media is checked against file size caps (10 MB images / 45 MB videos), MIME allowlists, filename sanitization, and binary magic-byte signatures.
- Sample asset loading uses canonical `path.resolve` confinement checks.
- Automated Vitest tests verify geospatial math, 10m RMSE enforcement, security validation, and Express API endpoints.
