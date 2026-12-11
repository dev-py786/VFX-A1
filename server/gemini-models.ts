export const DEFAULT_GEMINI_AGENT_MODEL = 'gemini-3.8-flash';
export const GEMINI_AGENT_OVERLOAD_FALLBACK = 'gemini-3.5-flash-lite';
export const GEMINI_AGENT_RETRY_DELAYS_MS = [1000, 2500] as const;

/** Keep the selected model ID intact; the Gemini API determines availability. */
export function resolveGeminiModelName(requested?: string): string {
  const model = requested?.trim() || DEFAULT_GEMINI_AGENT_MODEL;
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(model)) {
    throw new Error(
      'Invalid Gemini model ID "' + model.slice(0, 80) +
      '". Use the exact model ID shown by Google AI Studio, for example gemini-3.8-flash.',
    );
  }
  return model;
}

export function isGeminiOverloaded(error: unknown): boolean {
  const details = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : (() => {
          try { return JSON.stringify(error); } catch { return String(error ?? ''); }
        })();
  return /\b503\b|UNAVAILABLE|SERVICE[_\s-]*UNAVAILABLE|high demand|temporarily overloaded/i.test(details);
}
