import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  PlusCircle,
  ScanSearch,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  DetectedObject,
  DetectionAnalysisResponse,
  DisasterScenario,
  SeverityLevel,
  UavTelemetry,
} from '../shared/types';
import { SeverityIndicator } from './SeverityBadge';

interface DetectionLabViewProps {
  scenario: DisasterScenario;
  onSyncDetectionsToScenario: (detections: DetectedObject[]) => void;
}

const SAMPLE_FEEDS = [
  {
    id: 'earthquake',
    label: 'UAV Seismic Collapse',
    url: '/src/assets/images/uav_earthquake_damage_1796103547272.jpg',
    telemetry: {
      centerLat: 37.0662,
      centerLng: 37.3833,
      altitudeM: 280,
      fovDeg: 74,
      headingDeg: 6,
      pitchDeg: 2,
      imageWidth: 1408,
      imageHeight: 768,
      sensorName: 'Nadir High-Res Optical UAV',
    },
  },
  {
    id: 'flood',
    label: 'UAV Flood Corridor',
    url: '/src/assets/images/uav_flood_corridor_1796103547370.jpg',
    telemetry: {
      centerLat: 29.7355,
      centerLng: -95.015,
      altitudeM: 380,
      fovDeg: 78,
      headingDeg: 14,
      pitchDeg: 4,
      imageWidth: 1408,
      imageHeight: 768,
      sensorName: 'EO-SAR UAV Pod',
    },
  },
  {
    id: 'cyclone',
    label: 'Satellite Port Post-Storm',
    url: '/src/assets/images/sat_post_disaster_1796103548464.jpg',
    telemetry: {
      centerLat: 29.7355,
      centerLng: -95.015,
      altitudeM: 520,
      fovDeg: 72,
      headingDeg: 0,
      pitchDeg: 0,
      imageWidth: 1200,
      imageHeight: 900,
      sensorName: 'High-Res EO Orthophoto',
    },
  },
];

const BOX_STROKE: Record<SeverityLevel, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F97316',
  MODERATE: '#FACC15',
  LOW: '#22D3EE',
};

export function DetectionLabView({
  scenario,
  onSyncDetectionsToScenario,
}: DetectionLabViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeImageUrl, setActiveImageUrl] = useState<string>(scenario.sampleUavUrl);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<UavTelemetry>(scenario.uavTelemetry);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<DetectionAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncedMessage, setSyncedMessage] = useState<string | null>(null);

  // Annotated Video Generation state
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [annotatedVideoUrl, setAnnotatedVideoUrl] = useState<string | null>(null);

  // Client-side GSD preview
  const footprintWidthM =
    2 * telemetry.altitudeM * Math.tan(((telemetry.fovDeg / 2) * Math.PI) / 180);
  const gsdCmPerPx = (footprintWidthM / Math.max(1, telemetry.imageWidth)) * 100;

  const handleSelectSample = (sample: (typeof SAMPLE_FEEDS)[number]) => {
    setUploadedFile(null);
    setUploadedVideoUrl(null);
    setAnnotatedVideoUrl(null);
    setActiveImageUrl(sample.url);
    setTelemetry(sample.telemetry);
    setAnalysis(null);
    setError(null);
    setSyncedMessage(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSyncedMessage(null);
    setAnalysis(null);
    setAnnotatedVideoUrl(null);

    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'video/mp4',
      'video/webm',
    ];
    if (!allowed.includes(file.type)) {
      setError('Unsupported file type. Upload JPEG, PNG, WEBP, MP4, or WEBM.');
      return;
    }

    const maxBytes = file.type.startsWith('video/')
      ? 45 * 1024 * 1024
      : 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError('File exceeds maximum allowed size limit (10MB images / 45MB videos).');
      return;
    }

    setUploadedFile(file);
    const objectUrl = URL.createObjectURL(file);
    if (file.type.startsWith('video/')) {
      setUploadedVideoUrl(objectUrl);
    } else {
      setUploadedVideoUrl(null);
      setActiveImageUrl(objectUrl);
    }
  };

  const runImageDetection = async () => {
    setIsAnalyzing(true);
    setError(null);
    setSyncedMessage(null);

    try {
      let res: Response;
      if (uploadedFile && uploadedFile.type.startsWith('image/')) {
        const form = new FormData();
        form.append('file', uploadedFile);
        form.append('telemetry', JSON.stringify(telemetry));
        res = await fetch('/api/detect/upload', {
          method: 'POST',
          body: form,
        });
      } else {
        res = await fetch('/api/detect/sample', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scenarioId: scenario.id,
            imageUrl: activeImageUrl,
            telemetry,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Vision detection request failed.');
      }
      setAnalysis(data as DetectionAnalysisResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete detection.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  /**
   * Generates a real playable & downloadable annotated WebM video with bounding boxes,
   * confidence labels, and live WGS84 HUD telemetry using HTML5 Canvas + MediaRecorder.
   */
  const generateAnnotatedVideo = async () => {
    if (typeof MediaRecorder === 'undefined') {
      setError('MediaRecorder is unavailable in this browser environment.');
      return;
    }

    setIsGeneratingVideo(true);
    setVideoProgress(5);
    setError(null);
    setAnnotatedVideoUrl(null);

    try {
      // Ensure we have real AI detections first (either already computed or run now)
      let currentDetections = analysis?.detections ?? [];
      if (uploadedFile && uploadedFile.type.startsWith('video/') && uploadedVideoUrl) {
        // Validate video safely on server first
        const valForm = new FormData();
        valForm.append('file', uploadedFile);
        valForm.append('telemetry', JSON.stringify(telemetry));
        const valRes = await fetch('/api/detect/upload', {
          method: 'POST',
          body: valForm,
        });
        const valData = await valRes.json();
        if (!valRes.ok) {
          throw new Error(valData.error || 'Video validation failed.');
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 540;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      // If an uploaded video exists, sample 3 keyframes and run Gemini Vision on each;
      // otherwise run Gemini Vision on the active UAV image and render a smooth aerial pan sweep.
      const keyframes: Array<{
        drawSource: (c: CanvasRenderingContext2D, progress: number) => void;
        detections: DetectedObject[];
      }> = [];

      if (uploadedVideoUrl) {
        const videoEl = document.createElement('video');
        videoEl.src = uploadedVideoUrl;
        videoEl.muted = true;
        videoEl.playsInline = true;

        await new Promise<void>((resolve, reject) => {
          videoEl.onloadedmetadata = () => resolve();
          videoEl.onerror = () => reject(new Error('Failed to decode uploaded video.'));
        });

        const duration = Math.max(1, Math.min(8, videoEl.duration || 3));
        const sampleTimes = [0.2, duration * 0.5, Math.max(0.4, duration - 0.3)];

        for (let i = 0; i < sampleTimes.length; i++) {
          videoEl.currentTime = sampleTimes[i];
          await new Promise<void>((resolve) => {
            videoEl.onseeked = () => resolve();
          });

          ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          const base64 = dataUrl.split(',')[1];

          setVideoProgress(15 + i * 20);
          const frameRes = await fetch('/api/detect/frame', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64,
              mimeType: 'image/jpeg',
              telemetry,
              frameIndex: i,
            }),
          });
          const frameData = await frameRes.json();
          if (!frameRes.ok) {
            throw new Error(frameData.error || 'Keyframe detection failed.');
          }

          const snapshotImg = new Image();
          snapshotImg.src = dataUrl;
          await new Promise<void>((r) => {
            snapshotImg.onload = () => r();
          });

          keyframes.push({
            drawSource: (c) => c.drawImage(snapshotImg, 0, 0, canvas.width, canvas.height),
            detections: frameData.detections ?? [],
          });
          currentDetections = frameData.detections ?? currentDetections;
        }
      } else {
        if (currentDetections.length === 0) {
          const res = await fetch('/api/detect/sample', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              scenarioId: scenario.id,
              imageUrl: activeImageUrl,
              telemetry,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Unable to detect objects for annotated video.');
          }
          setAnalysis(data);
          currentDetections = data.detections ?? [];
        }

        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = activeImageUrl;
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to load aerial image for video synthesis.'));
        });

        keyframes.push({
          drawSource: (c, p) => {
            // Subtle aerial zoom/pan sweep across the orthophoto
            const zoom = 1 + 0.06 * Math.sin(p * Math.PI);
            const sw = img.width / zoom;
            const sh = img.height / zoom;
            const sx = ((img.width - sw) / 2) * (0.5 + 0.5 * Math.cos(p * Math.PI));
            const sy = (img.height - sh) / 2;
            c.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          },
          detections: currentDetections,
        });
      }

      setVideoProgress(70);

      // Encode annotated video stream via MediaRecorder
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const stream = canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDone = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: 'video/webm' }));
        };
      });

      recorder.start();

      const totalFrames = 72; // 3 seconds at 24fps
      for (let f = 0; f < totalFrames; f++) {
        const progress = f / totalFrames;
        const kfIdx = Math.min(
          keyframes.length - 1,
          Math.floor(progress * keyframes.length),
        );
        const kf = keyframes[kfIdx];

        kf.drawSource(ctx, progress);

        // Draw dark HUD header strip
        ctx.fillStyle = 'rgba(6, 10, 20, 0.82)';
        ctx.fillRect(0, 0, canvas.width, 38);
        ctx.fillStyle = '#22D3EE';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(
          `VANGUARD EO UAV FEED · LAT ${telemetry.centerLat.toFixed(4)} LNG ${telemetry.centerLng.toFixed(4)} · ALT ${telemetry.altitudeM}m · GSD ${gsdCmPerPx.toFixed(1)}cm/px`,
          14,
          24,
        );

        // Draw bounding boxes & georeference labels
        for (const det of kf.detections) {
          const x = (det.bbox.xmin / 1000) * canvas.width;
          const y = (det.bbox.ymin / 1000) * canvas.height;
          const w = ((det.bbox.xmax - det.bbox.xmin) / 1000) * canvas.width;
          const h = ((det.bbox.ymax - det.bbox.ymin) / 1000) * canvas.height;
          const color = BOX_STROKE[det.severity] || '#22D3EE';

          ctx.strokeStyle = color;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x, y, w, h);

          const tag = `${det.label} (${Math.round(det.confidence * 100)}%)`;
          ctx.font = '600 11px sans-serif';
          const textW = ctx.measureText(tag).width + 12;
          const labelY = Math.max(40, y - 20);
          ctx.fillStyle = 'rgba(6, 10, 20, 0.88)';
          ctx.fillRect(x, labelY, textW, 18);
          ctx.fillStyle = color;
          ctx.fillText(tag, x + 6, labelY + 13);
        }

        setVideoProgress(70 + Math.round((f / totalFrames) * 28));
        await new Promise((r) => setTimeout(r, 38));
      }

      recorder.stop();
      const blob = await recordingDone;
      setAnnotatedVideoUrl(URL.createObjectURL(blob));
      setVideoProgress(100);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Annotated video generation failed.',
      );
    } finally {
      setIsGeneratingVideo(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            AI Detection & Georeferencing Laboratory
          </h1>
          <p className="text-xs text-slate-400">
            Upload aerial UAV/satellite images or videos for multimodal damage detection, WGS84 projection, and annotated video synthesis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload aerial image or video file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#0D1526] text-slate-100 border border-slate-700 rounded hover:border-cyan-500/60 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>Upload Image / Video</span>
          </button>
          <button
            type="button"
            onClick={runImageDetection}
            disabled={isAnalyzing || Boolean(uploadedVideoUrl)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isAnalyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <ScanSearch className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isAnalyzing ? 'Running Gemini Vision...' : 'Detect & Georeference'}</span>
          </button>
          <button
            type="button"
            onClick={generateAnnotatedVideo}
            disabled={isGeneratingVideo}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-[#111B33] text-cyan-300 border border-cyan-500/40 rounded hover:border-cyan-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isGeneratingVideo ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Film className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isGeneratingVideo
                ? `Encoding Video (${videoProgress}%)`
                : 'Generate Annotated Video'}
            </span>
          </button>
        </div>
      </div>

      {/* Preset Sample Selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400 mr-1">Survey Feeds:</span>
        {SAMPLE_FEEDS.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => handleSelectSample(sample)}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
              activeImageUrl === sample.url && !uploadedFile
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/50'
                : 'bg-[#0B1221] text-slate-300 border-slate-800 hover:border-slate-600'
            }`}
          >
            {sample.label}
          </button>
        ))}
        {uploadedFile && (
          <span className="text-xs font-mono text-cyan-300 ml-2">
            Loaded: {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(0)} KB)
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-950/50 border border-red-700/60 rounded-lg text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {syncedMessage && (
        <div
          role="status"
          className="p-3 bg-cyan-950/50 border border-cyan-500/50 rounded-lg text-xs text-cyan-200"
        >
          {syncedMessage}
        </div>
      )}

      {/* Main Workspace: Viewport + Telemetry Calibration */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Annotated Media Viewport */}
        <section className="xl:col-span-8 bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs font-mono">
            <span className="text-slate-300">
              Sensor: {telemetry.sensorName} · {telemetry.imageWidth}×{telemetry.imageHeight}px
            </span>
            <span className="text-cyan-400">
              GSD: {gsdCmPerPx.toFixed(1)} cm/px · Swath: {footprintWidthM.toFixed(0)}m wide
            </span>
          </div>

          <div className="relative bg-[#060A14]">
            {uploadedVideoUrl ? (
              <video
                src={uploadedVideoUrl}
                controls
                className="w-full max-h-[480px] object-contain"
              />
            ) : (
              <div className="relative w-full">
                <img
                  src={activeImageUrl}
                  alt="Aerial disaster survey feed for object detection"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto max-h-[500px] object-contain mx-auto block"
                />
                {/* Bounding-Box SVG Overlay */}
                {analysis && analysis.detections.length > 0 && (
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-label="Object detection bounding boxes"
                  >
                    {analysis.detections.map((det) => {
                      const x = det.bbox.xmin;
                      const y = det.bbox.ymin;
                      const w = det.bbox.xmax - det.bbox.xmin;
                      const h = det.bbox.ymax - det.bbox.ymin;
                      const color = BOX_STROKE[det.severity];

                      return (
                        <g key={det.id}>
                          <rect
                            x={x}
                            y={y}
                            width={w}
                            height={h}
                            fill="transparent"
                            stroke={color}
                            strokeWidth={4}
                          />
                          <rect
                            x={x}
                            y={Math.max(0, y - 34)}
                            width={Math.min(460, Math.max(180, det.label.length * 10 + 70))}
                            height={30}
                            fill="rgba(6, 10, 20, 0.88)"
                          />
                          <text
                            x={x + 8}
                            y={Math.max(20, y - 13)}
                            fill={color}
                            fontSize="18"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {det.label} · {Math.round(det.confidence * 100)}%
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>
            )}
          </div>

          {/* Annotated Video Output Card */}
          {annotatedVideoUrl && (
            <div className="p-4 border-t border-slate-800 bg-[#080D1A] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-cyan-300">
                  Annotated Reconnaissance Video Ready (.webm)
                </span>
                <a
                  href={annotatedVideoUrl}
                  download={`vanguard_annotated_${scenario.id}.webm`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Annotated Video</span>
                </a>
              </div>
              <video
                src={annotatedVideoUrl}
                controls
                className="w-full max-h-[320px] rounded border border-slate-800"
              />
            </div>
          )}
        </section>

        {/* Right: UAV Camera Telemetry & 10m RMSE Audit */}
        <aside className="xl:col-span-4 space-y-5">
          <section className="bg-[#0B1221] border border-slate-800 rounded-lg p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-100 border-b border-slate-800 pb-2.5">
              UAV Photogrammetry Parameters
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400 block">Center Lat (°)</span>
                <input
                  type="number"
                  step="0.0001"
                  value={telemetry.centerLat}
                  onChange={(e) =>
                    setTelemetry((t) => ({ ...t, centerLat: Number(e.target.value) }))
                  }
                  className="w-full bg-[#080D1A] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400 block">Center Lng (°)</span>
                <input
                  type="number"
                  step="0.0001"
                  value={telemetry.centerLng}
                  onChange={(e) =>
                    setTelemetry((t) => ({ ...t, centerLng: Number(e.target.value) }))
                  }
                  className="w-full bg-[#080D1A] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400 block">Altitude (m)</span>
                <input
                  type="number"
                  min={20}
                  max={20000}
                  value={telemetry.altitudeM}
                  onChange={(e) =>
                    setTelemetry((t) => ({ ...t, altitudeM: Number(e.target.value) }))
                  }
                  className="w-full bg-[#080D1A] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400 block">Horizontal FOV (°)</span>
                <input
                  type="number"
                  min={15}
                  max={130}
                  value={telemetry.fovDeg}
                  onChange={(e) =>
                    setTelemetry((t) => ({ ...t, fovDeg: Number(e.target.value) }))
                  }
                  className="w-full bg-[#080D1A] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400 block">Heading (°)</span>
                <input
                  type="number"
                  value={telemetry.headingDeg}
                  onChange={(e) =>
                    setTelemetry((t) => ({ ...t, headingDeg: Number(e.target.value) }))
                  }
                  className="w-full bg-[#080D1A] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400 block">Nadir Pitch (°)</span>
                <input
                  type="number"
                  value={telemetry.pitchDeg}
                  onChange={(e) =>
                    setTelemetry((t) => ({ ...t, pitchDeg: Number(e.target.value) }))
                  }
                  className="w-full bg-[#080D1A] border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
            </div>
          </section>

          {analysis && (
            <section className="bg-[#0B1221] border border-slate-800 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Inference & 10m Accuracy Audit
                </h2>
                {analysis.georeferenceAudit.passesTenMeterTarget ? (
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-cyan-400">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>PASS &le; 10m</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-red-400">
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>EXCEEDS 10m</span>
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {analysis.summary}
              </p>

              <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-800 font-mono">
                <div>
                  <span className="text-slate-400 block">Georef RMSE</span>
                  <span className="text-slate-100 font-semibold tabular-nums">
                    {analysis.georeferenceAudit.rmseMeters} m
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Latency / Cache</span>
                  <span className="text-slate-100 font-semibold tabular-nums">
                    {analysis.processingMs}ms ({analysis.cached ? 'HIT' : 'LIVE'})
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onSyncDetectionsToScenario(analysis.detections);
                  setSyncedMessage(
                    `Synced ${analysis.detections.length} georeferenced detections to Intelligence Map and GIS exports.`,
                  );
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 rounded hover:bg-cyan-500/25 transition-colors cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sync Detections to Map & Exports</span>
              </button>
            </section>
          )}
        </aside>
      </div>

      {/* Georeferenced Detection Output Table */}
      {analysis && analysis.detections.length > 0 && (
        <section className="bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Georeferenced Detection Manifest ({analysis.detections.length})
            </h2>
            <span className="text-xs font-mono text-slate-400">
              Model: {analysis.modelUsed}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#080D1A] text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Object Label</th>
                  <th className="py-2.5 px-4 font-medium">Severity</th>
                  <th className="py-2.5 px-4 font-medium text-right">Confidence</th>
                  <th className="py-2.5 px-4 font-medium text-right">WGS84 Coordinates</th>
                  <th className="py-2.5 px-4 font-medium text-right">Error (10m Target)</th>
                  <th className="py-2.5 px-4 font-medium">Assessment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {analysis.detections.map((det) => (
                  <tr key={det.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-medium text-slate-100">
                      {det.label}
                    </td>
                    <td className="py-2.5 px-4">
                      <SeverityIndicator level={det.severity} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-cyan-300">
                      {(det.confidence * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200">
                      {det.worldCoords.lat.toFixed(6)}, {det.worldCoords.lng.toFixed(6)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200">
                      ±{det.estimatedErrorMeters.toFixed(2)}m ({det.withinTenMeterTarget ? 'PASS' : 'HIGH'})
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">{det.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
