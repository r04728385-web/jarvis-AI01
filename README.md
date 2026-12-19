# J.A.R.V.I.S. AI
Deploy as a Render Web Service.
Build: `pip install -r requirements.txt`
Start: `gunicorn app:app --workers 1 --threads 4 --timeout 120`
Environment: `GEMINI_API_KEY` (secret), optional `GEMINI_MODEL` (default `gemini-3.8-flash`).
For persistent SQLite memory on Render, attach a persistent disk and set `JARVIS_DB_PATH` to its mount path.
X-Ray is a visual simulation based on visible camera frames, not real radiography.
