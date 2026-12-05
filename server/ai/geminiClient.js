/**
 * geminiClient.js — High-Availability Gemini AI Service
 *
 * Fast multi-model fallback chain:
 * ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-3.5-flash', 'gemini-3.6-flash']
 * Ultra-fast responses with resilient error recovery.
 */

import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];
// Override with GEMINI_MODELS=model1,model2 (comma-separated) without a code change
const SUPPORTED_MODELS = process.env.GEMINI_MODELS
  ? process.env.GEMINI_MODELS.split(',').map(m => m.trim()).filter(Boolean)
  : DEFAULT_MODELS;

let _aiInstance = null;

function getAI() {
  if (!_aiInstance && process.env.GEMINI_API_KEY) {
    // GEMINI_BASE_URL points the client at another endpoint (a proxy, or a local mock in load tests)
    _aiInstance = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, ...(process.env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: process.env.GEMINI_BASE_URL } } : {}) });
  }
  return _aiInstance;
}

export const isAIConfigured = () => Boolean(process.env.GEMINI_API_KEY);

/** The one shared Gemini client (null when no key is set). Everything that talks to Gemini goes through this file. */
export const getGeminiClient = () => getAI();

/** Models for reading images (receipts and passbook pages). Order chosen by real measurements (Dec 2026):
 *  gemini-3.5-flash read receipts right in ~3 s and a tilted passbook photo 16/16; 3.6-flash was right but ~11-25 s;
 *  3.8-flash timed out under load; flash-lite is fast but shifted dates on tilted photos (3/16), so it is the last fallback.
 *  Every model stays in the list. Override with GEMINI_VISION_MODELS (or GEMINI_MODELS for receipts, as before). */
export const visionModels = (kind = 'statement') => {
  if (process.env.GEMINI_VISION_MODELS) return process.env.GEMINI_VISION_MODELS.split(',').map((m) => m.trim()).filter(Boolean);
  if (kind === 'receipt' && process.env.GEMINI_MODELS) return process.env.GEMINI_MODELS.split(',').map((m) => m.trim()).filter(Boolean);
  return ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
};

// ─── Multi-model resilient caller ───────────────────────────────────────────
/**
 * Call Gemini with automatic model failover and fast Google Search Grounding.
 *
 * @param {string}  prompt
 * @param {object}  [opts]
 * @param {number}  [opts.timeoutMs]      default: 5000
 * @param {boolean} [opts.useSearch]      default: false
 * @returns {Promise<string>}
 */
export const callGemini = async (prompt, opts = {}) => {
  const ai = getAI();
  if (!ai) throw new Error('GEMINI_NOT_CONFIGURED');

  const timeoutMs = opts.timeoutMs ?? 5000;
  const useSearch = opts.useSearch ?? false;
  let lastError = null;

  // 1. Fast search grounding attempt (single model, 3s max)
  if (useSearch) {
    try {
      const searchCall = ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: [{ googleSearch: {} }],
      });

      const aiRes = await Promise.race([
        searchCall,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('AI_SEARCH_TIMEOUT')), 3000)
        ),
      ]);

      const text = aiRes?.text || aiRes?.response?.text() || '';
      if (text && text.trim()) {
        return text;
      }
    } catch (err) {
      console.warn(
        `⚠️ Fast search skipped (${err.message || err}). Falling back to instant direct generation...`
      );
      lastError = err;
    }
  }

  // 2. Direct generation across working models (3.5s timeout each); opts.models picks a different order (e.g. stronger vision models)
  for (const model of opts.models || SUPPORTED_MODELS) {
    try {
      const directCall = ai.models.generateContent({
        model,
        // opts.parts: extra inputs such as a photo or PDF ({ inlineData: { mimeType, data } })
        contents: [{ role: 'user', parts: [{ text: prompt }, ...(opts.parts || [])] }],
      });

      const aiRes = await Promise.race([
        directCall,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('AI_TIMEOUT')), Math.min(timeoutMs, opts.perModelMs ?? 3500))
        ),
      ]);

      const text = aiRes?.text || aiRes?.response?.text() || '';
      if (text && text.trim()) {
        return text;
      }
    } catch (err) {
      console.warn(
        `⚠️ Model ${model} direct generation skipped (${err.message || err}). Trying next model...`
      );
      lastError = err;
    }
  }

  throw lastError || new Error('ALL_GEMINI_MODELS_FAILED');
};

// ─── Tool calling (the AI asks our code for numbers) ─────────────────────────
/**
 * One model turn with tools. Returns { functionCalls, text, content } so the caller can run the tools and continue.
 * Tries each model in turn; a model that fails or times out is skipped.
 */
export const generateWithTools = async ({ contents, tools, systemInstruction, timeoutMs = 12000 }) => {
  const ai = getAI();
  if (!ai) throw new Error('GEMINI_NOT_CONFIGURED');
  let lastError = null;
  for (const model of SUPPORTED_MODELS) {
    try {
      const call = ai.models.generateContent({ model, contents, config: { tools: [{ functionDeclarations: tools }], systemInstruction, temperature: 0.2 } });
      const res = await Promise.race([call, new Promise((_, reject) => setTimeout(() => reject(new Error('AI_TIMEOUT')), timeoutMs))]);
      const content = res?.candidates?.[0]?.content;
      if (!content) throw new Error('EMPTY_RESPONSE');
      return { functionCalls: res.functionCalls || [], text: res.text || '', content };
    } catch (err) {
      console.warn(`⚠️ Model ${model} tool call skipped (${err.message || err}). Trying next model...`);
      lastError = err;
    }
  }
  throw lastError || new Error('ALL_GEMINI_MODELS_FAILED');
};

// ─── JSON extraction ─────────────────────────────────────────────────────────
/**
 * Strip markdown code-fences and extract the first complete JSON object.
 */
export const extractJSON = (rawText) => {
  if (!rawText) return null;
  try {
    const cleaned = String(rawText)
      .replace(/```(?:json)?/gi, '')
      .replace(/```/g, '')
      .trim();

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      return null;
    }

    return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
};

/**
 * Convenience: call Gemini and immediately extract JSON.
 * Returns `null` on error.
 */
export const callGeminiJSON = async (prompt, opts = {}) => {
  try {
    const raw = await callGemini(prompt, opts);
    return extractJSON(raw);
  } catch (err) {
    console.error('callGeminiJSON error:', err.message);
    return null;
  }
};

export default { callGemini, callGeminiJSON, extractJSON, isAIConfigured, generateWithTools };
