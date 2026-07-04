# Relay — AI Decision Desk

A dependency-free working prototype for AI-assisted request triage. A rule-based decision engine evaluates five raw incoming requests against live operating constraints, ranks them, and shows priority, confidence, recommended action, owner, suggested response, and decision rationale.

## Run

Open `index.html` in a browser, or serve the folder with any static server.

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Prototype assumptions

- Two staff members are available (the scenario did not specify a number).
- Three appointment slots remain today.
- Currency is Bahraini dinar (BHD), displayed to three decimal places.
- Refunds over BHD 25.000 need manager approval.
- The VIP list and knowledge base are trusted sources.
- All five requests arrive simultaneously. Arrival order and waiting time do not affect priority.

The decision model lives in `decide()` in `app.js`. It calculates priority from request signals such as VIP status, urgency, financial harm, anger, same-day intent, and knowledge-base coverage. It does not use arrival time. It independently checks confidence and authority: high confidence does not bypass a manager approval limit.

The “Run next decision” button processes the highest-priority open request and triggers its recommended workflow. High-impact actions outside policy limits, and ambiguous urgent issues, are routed to a human rather than executed by AI.
