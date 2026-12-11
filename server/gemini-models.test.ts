import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEMINI_AGENT_MODEL,
  GEMINI_AGENT_OVERLOAD_FALLBACK,
  isGeminiOverloaded,
  resolveGeminiModelName,
} from './gemini-models';

test('Gemini model resolver preserves the exact selected model ID', () => {
  assert.equal(resolveGeminiModelName('gemini-3.8-flash'), 'gemini-3.8-flash');
  assert.equal(resolveGeminiModelName('gemini-4-hydrogen'), 'gemini-4-hydrogen');
  assert.equal(resolveGeminiModelName('custom-gemini-preview-2026'), 'custom-gemini-preview-2026');
});

test('Gemini model resolver uses its default only when no model was selected', () => {
  assert.equal(resolveGeminiModelName(undefined), DEFAULT_GEMINI_AGENT_MODEL);
  assert.equal(resolveGeminiModelName('   '), DEFAULT_GEMINI_AGENT_MODEL);
});

test('Gemini model resolver rejects malformed IDs instead of silently switching models', () => {
  assert.throws(() => resolveGeminiModelName('models/gemini-3.8-flash'), /Invalid Gemini model ID/);
  assert.throws(() => resolveGeminiModelName('gemini model'), /Invalid Gemini model ID/);
});

test('Gemini overload detection identifies transient 503 responses only', () => {
  assert.equal(
    isGeminiOverloaded(new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}')),
    true,
  );
  assert.equal(isGeminiOverloaded(new Error('HTTP 429 quota exceeded')), false);
  assert.equal(isGeminiOverloaded(new Error('HTTP 404 model not found')), false);
});

test('Gemini overload fallback has an explicit supported model ID', () => {
  assert.equal(GEMINI_AGENT_OVERLOAD_FALLBACK, 'gemini-3.5-flash-lite');
});
