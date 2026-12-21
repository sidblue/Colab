# Coach Ana — Protocols Drop-In Pack

Included files:
- `protocols.json` — Editable training rules, TSB cutoffs, intensity distribution, and session templates.
- `protocols-helper.js` — Drop-in ES module that loads `protocols.json` and builds your AI system prompt with live Intervals.icu metrics.

## How to wire it into `app.js`

1. Drop both `protocols.json` and `protocols-helper.js` into the root of your GitHub repo (same folder as `index.html` and `app.js`).
2. Import the helper at the top of `app.js`:

```javascript
import { buildSystemPrompt } from './protocols-helper.js';
```

3. Before calling your AI API, build the system prompt using your live Intervals.icu values:

```javascript
const systemPrompt = await buildSystemPrompt({
  liveFtp: athleteState.ftp, // from Intervals.icu
  tsb: athleteState.tsb,     // from Intervals.icu
  extraContext: 'Upcoming week has normal Mon-Fri 9-5:30 work schedule.'
});
```

4. If you use a service worker (`sw.js`), make sure `protocols.json` is either fetched network-first or excluded from aggressive caching so edits in GitHub take effect immediately.
