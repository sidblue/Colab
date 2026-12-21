# Coach Ana — Wired Drop-In Pack (v4)

Replace these three files in your GitHub repo root:
- `app.js` — Includes `loadCoachProtocols()`, `buildCoachAnaSystemPrompt()`, `askCoachAnaGemini()`, and auto-wiring for common chat/send buttons (`#coachChatInput`, `#coachSendBtn`, `#askCoachBtn`, `#coachChatThread`).
- `protocols.json` — Your editable training protocols.
- `sw.js` — Network-first caching for `protocols.json` (version bumped to `v412`).
