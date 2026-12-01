import { afterEach, describe, expect, it } from 'vitest';
import {
  analyzeDisasterImageryWithGemini,
  clearAiCache,
  createGeminiClient,
} from '../src/server/ai/geminiClient.ts';
import {
  generateIntelligenceReportWithGemini,
  runMultiAgentOrchestration,
} from '../src/server/ai/agentOrchestrator.ts';
import { DISASTER_SCENARIOS } from '../src/server/data/missionStore.ts';

describe('AI Vision, Multi-Agent Communication & Report Error Handling', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
    clearAiCache();
  });

  it('throws explicit configuration error when GEMINI_API_KEY is missing instead of masking failures', async () => {
    delete process.env.GEMINI_API_KEY;
    expect(() => createGeminiClient()).toThrow(/GEMINI_API_KEY/);

    await expect(
      analyzeDisasterImageryWithGemini({
        imageBase64: 'AAAA',
        mimeType: 'image/jpeg',
        telemetry: DISASTER_SCENARIOS[0].uavTelemetry,
        gcps: DISASTER_SCENARIOS[0].gcps,
      }),
    ).rejects.toThrow(/GEMINI_API_KEY/);

    await expect(
      runMultiAgentOrchestration(DISASTER_SCENARIOS[0]),
    ).rejects.toThrow(/GEMINI_API_KEY/);

    await expect(
      generateIntelligenceReportWithGemini(DISASTER_SCENARIOS[0]),
    ).rejects.toThrow(/GEMINI_API_KEY/);
  });
});
