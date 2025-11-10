# dhanaseelan-aiml-project

This project contains a simple demo of **AI Phycartist** — a sentiment-based assistant with a Jarvis-like voice.

## Structure
- `backend/` — Flask backend with a sample sklearn model (`model.pkl`), endpoints:
  - `POST /analyze` -> {text} returns distress percent and suggestions
  - `POST /speak` -> {text} returns mp3 audio

- `frontend/` — Vite + React frontend (simple chat UI). Configure API via VITE_API_BASE env var if needed.

## Quick start (local)

### Backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python app.py
```

### Frontend
```bash
cd frontend
npm install
npm run dev
# open http://localhost:5173
```

## Notes
- `backend/model.pkl` is a tiny demo model trained on a few sample sentences. Replace with your Kaggle model if you have one (joblib/sklearn pipeline recommended).
- TTS uses gTTS (internet required). Install ffmpeg if you want additional audio processing.
