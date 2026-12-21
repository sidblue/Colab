# Coach Ana — Complete Drop-In Pack (v3)

Replace these files in the root of your GitHub repo:
- `app.js` — Full script from your snippet, with `loadCoachProtocols()`, `buildCoachAnaSystemPrompt()`, and `askCoachAnaGemini()` already wired in (no ES module `import` needed).
- `protocols.json` — Your editable training protocols.
- `sw.js` — Network-first caching for `protocols.json` so updates aren't stuck in cache.

## How to call it in your existing AI button/handler
```javascript
const reply = await askCoachAnaGemini(
  "Build me a 7-day plan for Mallorca prep.",
  "Keep weekday rides under 90 mins."
);
```
