/**
 * Coach Ana — Training Protocols Loader & System Prompt Builder
 * Drop this file alongside `protocols.json` in your GitHub repo root.
 */

let _cachedProtocols = null;

/**
 * Loads `protocols.json` (with in-memory caching).
 * @param {string} url - Path to protocols.json (defaults to './protocols.json')
 * @returns {Promise<Object>}
 */
export async function loadProtocols(url = './protocols.json') {
  if (_cachedProtocols) return _cachedProtocols;
  const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load training protocols (${res.status})`);
  }
  _cachedProtocols = await res.json();
  return _cachedProtocols;
}

/**
 * Builds the system prompt for your AI call with strict protocol citations.
 * @param {Object} [options]
 * @param {number|null} [options.liveFtp] - Live eFTP/FTP fetched from Intervals.icu
 * @param {number|null} [options.tsb] - Current Training Stress Balance (Form)
 * @param {string} [options.extraContext] - Any extra athlete notes or schedule tweaks
 * @returns {Promise<string>}
 */
export async function buildSystemPrompt({ liveFtp = null, tsb = null, extraContext = '' } = {}) {
  const protocols = await loadProtocols();

  const liveMetrics = [
    liveFtp !== null ? `- Live Intervals.icu FTP/eFTP: ${liveFtp} W` : '- Live Intervals.icu FTP/eFTP: Not provided (do not hardcode)',
    tsb !== null ? `- Current TSB (Form): ${tsb}` : '- Current TSB (Form): Not provided'
  ].join('\n');

  return [
    'You are Coach Ana, an evidence-based cycling coach.',
    'Follow the training protocols below strictly and do NOT invent coaching rules when a scenario is not covered.',
    'For every prescribed workout, include a `protocolRef` citing the exact rule ID used (e.g., DIST-01, REC-01, SES-01).',
    '',
    'LIVE ATHLETE METRICS:',
    liveMetrics,
    extraContext ? `\nADDITIONAL CONTEXT:\n${extraContext}` : '',
    '',
    `PROTOCOLS (v${protocols.metadata?.version || '1.0.0'}, updated ${protocols.metadata?.lastUpdated || 'unknown'}):`,
    JSON.stringify(protocols, null, 2)
  ].filter(Boolean).join('\n');
}
