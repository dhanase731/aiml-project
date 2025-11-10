import os
import io
import json
import tempfile
import logging
import re
import time
from datetime import datetime
from threading import Lock
from functools import wraps

from flask import Flask, request, jsonify, send_file
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_cors import CORS  # Enable CORS for frontend requests
from werkzeug.utils import secure_filename

# Optional imports
try:
    import bleach
except ImportError:
    bleach = None

try:
    import joblib
except ImportError:
    joblib = None

try:
    import torch
except ImportError:
    torch = None

try:
    from transformers import pipeline
except ImportError:
    pipeline = None

try:
    import pyttsx3
except ImportError:
    pyttsx3 = None

try:
    from gtts import gTTS
except ImportError:
    gTTS = None

try:
    from twilio.rest import Client as TwilioClient
except ImportError:
    TwilioClient = None

try:
    from pydub import AudioSegment
except ImportError:
    AudioSegment = None

try:
    from googletrans import Translator
except ImportError:
    Translator = None

try:
    from pysentimiento import create_analyzer
except ImportError:
    create_analyzer = None

from logging.handlers import RotatingFileHandler

# Setup logging
LOG_FILE = os.environ.get("LOG_FILE", "ai_phycartist.log")
logger = logging.getLogger("ai_phycartist")
logger.setLevel(logging.INFO)

if not logger.handlers:
    rfh = RotatingFileHandler(LOG_FILE, maxBytes=5 * 1024 * 1024, backupCount=3)
    formatter = logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s')
    rfh.setFormatter(formatter)
    logger.addHandler(rfh)

    ch = logging.StreamHandler()
    ch.setFormatter(formatter)
    logger.addHandler(ch)

# Flask app and CORS
app = Flask(__name__)
CORS(app)

app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-key-change-in-production')
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB upload limit

# Rate limiter
limiter = Limiter(key_func=get_remote_address, default_limits=["1000 per hour", "100 per minute"])
limiter.init_app(app)

# Models directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.path.join(BASE_DIR, "models")
os.makedirs(MODEL_DIR, exist_ok=True)

# Global state for model
MODEL = None
MODEL_TYPE = None
MODEL_LOCK = Lock()

# Initialize analyzers and translator
sentiment_analyzer = None
emotion_analyzer = None
translator = None
translation_pipeline = None

# Initialize pysentimiento analyzers
if create_analyzer:
    try:
        sentiment_analyzer = create_analyzer(task="sentiment", lang="en")
        emotion_analyzer = create_analyzer(task="emotion", lang="en")
        logger.info("Loaded pysentimiento analyzers")
    except Exception as e:
        logger.warning(f"Could not load pysentimiento: {e}")

# Initialize translator
if Translator:
    try:
        translator = Translator()
        logger.info("Loaded Google Translator")
    except Exception as e:
        logger.warning(f"Could not load translator: {e}")

# Initialize translation pipeline
if pipeline:
    try:
        translation_pipeline = pipeline("translation", model="Helsinki-NLP/opus-mt-ta-en")
        logger.info("Loaded Tamil-English translation model")
    except Exception as e:
        logger.warning(f"Could not load translation model: {e}")

# Crisis keywords - Enhanced detection
CRISIS_KEYWORDS = [
    # Direct suicide references
    'suicide', 'suicidal', 'kill myself', 'end my life', 'want to die', 'better off dead',
    'take my own life', 'end it all', 'not worth living', 'rather be dead',
    
    # Self-harm references  
    'self harm', 'self-harm', 'cut myself', 'hurt myself', 'harm myself',
    'cutting', 'burning myself', 'overdose', 'pills to die',
    
    # Methods and means
    'jump off', 'bridge', 'rope', 'gun', 'razor', 'knife', 'poison',
    'hanging', 'drowning', 'pills', 'medication overdose',
    
    # Emotional crisis indicators
    'worthless', 'hopeless', 'no hope', 'cant go on', "can't go on", 
    'give up', 'no point', 'emergency', 'help me', 'save me',
    'nobody cares', 'alone forever', 'tired of living', 'want it to end',
    
    # Variations and misspellings
    'sucide', 'suside', 'kill my self', 'end it', 'done with life'
]

DISCLAIMER = (
    "AI Phycartist is a supportive tool for managing mental distress. "
    "It is NOT a replacement for professional medical or psychiatric care. "
    "If you are in immediate danger, contact emergency services immediately: "
    "US: 988 (Suicide & Crisis Lifeline), Emergency: 911"
)

# Helper functions
def sanitize_input(text, max_length=5000):
    if not text or not isinstance(text, str):
        return ""
    text = text[:max_length]
    if bleach:
        try:
            text = bleach.clean(text, tags=[], strip=True)
        except Exception:
            pass
    text = ' '.join(text.split())
    return text

def detect_crisis(text):
    if not text:
        return False
    
    text_lower = text.lower().strip()
    
    # Direct keyword matching
    for kw in CRISIS_KEYWORDS:
        if kw in text_lower:
            logger.warning(f"🚨 CRISIS KEYWORD DETECTED: '{kw}' in text: '{text}'")
            return True
    
    # Enhanced pattern matching
    crisis_patterns = [
        r'\b(want to|going to|plan to|thinking about)\s*(die|kill|hurt|end)\b',
        r'\b(no\s*point|give\s*up|can\'?t\s*go\s*on|done with life)\b',
        r'\b(end\s*it\s*all|better\s*off\s*dead|rather\s*be\s*dead)\b',
        r'\b(kill\s*my\s*self|take\s*my\s*life|hurt\s*my\s*self)\b',
        r'\b(nobody\s*cares|alone\s*forever|tired\s*of\s*living)\b',
        r'\b(want\s*it\s*to\s*end|make\s*it\s*stop|can\'?t\s*take\s*it)\b'
    ]
    
    for pattern in crisis_patterns:
        if re.search(pattern, text_lower):
            logger.warning(f"🚨 CRISIS PATTERN DETECTED: '{pattern}' in text: '{text}'")
            return True
    
    # Check for single word crisis indicators
    single_word_crisis = ['suicide', 'suicidal', 'kill', 'die', 'death', 'end']
    words = text_lower.split()
    
    for word in words:
        if word in single_word_crisis and len(words) <= 3:  # Short messages with crisis words
            logger.warning(f"🚨 SINGLE WORD CRISIS: '{word}' in short text: '{text}'")
            return True
    
    return False

def load_model(preferred_path=None):
    global MODEL, MODEL_TYPE
    with MODEL_LOCK:
        if MODEL is not None:
            return MODEL, MODEL_TYPE

        candidates = []
        if preferred_path and os.path.isfile(preferred_path):
            candidates.append(preferred_path)
        candidates.extend([
            os.path.join(MODEL_DIR, "model.joblib"),
            os.path.join(MODEL_DIR, "model.pkl"),
            os.path.join(MODEL_DIR, "model.pt"),
            os.path.join(MODEL_DIR, "pytorch_model.pt"),
        ])

        errors = []
        for path in candidates:
            if not os.path.isfile(path):
                continue
            try:
                if path.endswith(('.joblib', '.pkl')):
                    if joblib is None:
                        continue
                    sz = os.path.getsize(path)
                    if sz > 500 * 1024 * 1024:
                        continue
                    model = joblib.load(path)
                    MODEL = model
                    MODEL_TYPE = "joblib"
                    logger.info(f"Loaded joblib model from {path}")
                    return MODEL, MODEL_TYPE
                elif path.endswith(('.pt', '.pth')):
                    if torch is None:
                        continue
                    loaded = torch.load(path, map_location='cpu')
                    MODEL = loaded
                    MODEL_TYPE = "torch"
                    logger.info(f"Loaded torch model from {path}")
                    return MODEL, MODEL_TYPE
            except Exception as e:
                errors.append(f"{path}: {e}")

        # Fallback to HuggingFace pipeline
        if pipeline:
            try:
                MODEL = pipeline("sentiment-analysis", model="distilbert-base-uncased-finetuned-sst-2-english")
                MODEL_TYPE = "hf-pipeline"
                logger.info("Loaded HuggingFace transformer pipeline model.")
                return MODEL, MODEL_TYPE
            except Exception as e:
                errors.append(f"transformer fallback: {e}")

        error_msg = f"No model loaded. Errors: {'; '.join(map(str, errors))}"
        logger.error(error_msg)
        raise RuntimeError(error_msg)

def model_predict_text(text):
    model, mtype = load_model()
    text_clean = sanitize_input(text, max_length=1000)
    if not text_clean:
        return 0.5
    try:
        if mtype == "hf-pipeline":
            results = model(text_clean)[0]
            label = str(results.get("label", "")).upper()
            score = float(results.get("score", 0.0))
            if "NEG" in label:
                distress = score
            else:
                distress = max(0.0, 1.0 - score) * 0.2
            return max(0.0, min(1.0, distress))
        elif mtype == "joblib":
            model_obj = model
            if hasattr(model_obj, "predict_proba"):
                probs = model_obj.predict_proba([text_clean])
                if probs.shape[1] == 2:
                    return float(probs[0, 1])
                else:
                    weights = list(range(probs.shape[1]))
                    weighted = sum(w * p for w, p in zip(weights, probs[0]))
                    max_weight = max(weights) if weights else 1
                    return weighted / max_weight
            else:
                pred = model_obj.predict([text_clean])[0]
                try:
                    val = float(pred)
                    max_val = getattr(model_obj, 'classes_', [4])
                    if hasattr(max_val, '__iter__'):
                        max_val = max(float(c) for c in max_val)
                    return max(0.0, min(1.0, val / max_val))
                except Exception:
                    pred_str = str(pred).lower()
                    if any(w in pred_str for w in ['neg', 'sad', 'depress']):
                        return 0.9
                    elif 'neu' in pred_str:
                        return 0.5
                    else:
                        return 0.1
        else:
            raise RuntimeError("PyTorch model inference requires custom implementation")
    except Exception as e:
        logger.error(f"Model prediction error: {e}")
        return 0.5

def generate_clinical_suggestions(distress, is_crisis=False):
    suggestions = []
    
    # CRISIS TAKES PRIORITY - Override everything else
    if is_crisis:
        suggestions.extend([
            {"type": "emergency", "text": "⚠️ CRISIS DETECTED: Your message indicates you may be in immediate danger. Please contact emergency services now.", "priority": "critical"},
            {"type": "hotline", "text": "🆘 US Crisis Lifeline: 988 (available 24/7) - Press 1 for immediate help", "priority": "critical"},
            {"type": "emergency", "text": "🚨 Emergency services: 911 - Call immediately if in danger", "priority": "critical"},
            {"type": "safety", "text": "Please reach out to a trusted friend, family member, or mental health professional immediately.", "priority": "critical"}
        ])
        # Return only crisis suggestions - don't add normal suggestions
        return suggestions
    
    # Normal suggestions only if NOT in crisis
    if distress < 0.3:
        suggestions.extend([
            {"type": "maintenance", "text": "Continue positive coping strategies."},
            {"type": "breathing", "text": "Try box breathing: 4 in, hold 4, out 4, hold 4."},
            {"type": "activity", "text": "Consider a brief mindfulness exercise or gentle movement."}
        ])
    elif distress < 0.5:
        suggestions.extend([
            {"type": "breathing", "text": "Practice deep breathing exercises for 5-10 minutes."},
            {"type": "grounding", "text": "Try the 5-4-3-2-1 grounding technique."},
            {"type": "movement", "text": "Consider light physical activity or stretching."}
        ])
    elif distress < 0.7:
        suggestions.extend([
            {"type": "support", "text": "Reach out to a trusted friend or family member."},
            {"type": "professional", "text": "Consider scheduling an appointment with a counselor."},
            {"type": "self-care", "text": "Engage in calming activities like reading or listening to music."}
        ])
    else:
        suggestions.extend([
            {"type": "urgent", "text": "Please consider seeking immediate professional support."},
            {"type": "hotline", "text": "Contact a mental health helpline: 988 (US)"},
            {"type": "emergency", "text": "If in immediate danger, call emergency services: 911"}
        ])
    
    return suggestions

def analyze_with_pysentimiento(text):
    """Analyze text using pysentimiento"""
    if not sentiment_analyzer or not emotion_analyzer:
        return None
    
    try:
        sent = sentiment_analyzer.predict(text)
        emo = emotion_analyzer.predict(text)
        p_neg = sent.probas.get("NEG", 0.0)
        p_sad = emo.probas.get("sadness", 0.0)
        p_fear = emo.probas.get("fear", 0.0)
        severity = min(1.0, p_neg + 0.5 * (p_sad + p_fear))
        
        return {
            "sentiment_label": sent.output,
            "sentiment_scores": sent.probas,
            "emotion_label": emo.output,
            "emotion_scores": emo.probas,
            "severity": severity,
        }
    except Exception as e:
        logger.error(f"Pysentimiento analysis error: {e}")
        return None

def translate_tamil_to_english(tamil_text):
    """Translate Tamil text to English"""
    english_text = None
    method_used = None
    
    # Try HuggingFace model first
    if translation_pipeline:
        try:
            result = translation_pipeline(tamil_text)
            english_text = result[0]['translation_text']
            method_used = "HuggingFace"
            logger.info(f"Translated using HuggingFace: {tamil_text[:50]}... -> {english_text[:50]}...")
        except Exception as e:
            logger.warning(f"HuggingFace translation failed: {e}")
    
    # Fallback to Google Translate
    if not english_text and translator:
        try:
            result = translator.translate(tamil_text, src='ta', dest='en')
            english_text = result.text
            method_used = "Google Translate"
            logger.info(f"Translated using Google: {tamil_text[:50]}... -> {english_text[:50]}...")
        except Exception as e:
            logger.warning(f"Google Translate failed: {e}")
    
    return english_text, method_used

def generate_tts_audio(text, format_type="mp3"):
    """Generate text-to-speech audio"""
    if not gTTS:
        return None
    
    try:
        tts = gTTS(text=text, lang='en', slow=False)
        audio_buffer = io.BytesIO()
        tts.write_to_fp(audio_buffer)
        audio_buffer.seek(0)
        return audio_buffer
    except Exception as e:
        logger.error(f"TTS generation error: {e}")
        return None

# Routes
@app.route("/")
def home():
    return jsonify({"message": "AI Phycartist Backend Running 🚀", "status": "online"})

@app.route("/analyze", methods=["POST"])
@limiter.limit("20 per minute")
def analyze():
    data = request.get_json()
    if not data or "text" not in data:
        return jsonify({"error": "Missing 'text' field"}), 400

    text = sanitize_input(data["text"])
    if not text:
        return jsonify({"error": "Empty text provided"}), 400

    # Check for crisis FIRST
    is_crisis = detect_crisis(text)
    logger.info(f"Crisis detection for '{text}': {is_crisis}")
    
    # Try pysentimiento first
    analysis = analyze_with_pysentimiento(text)
    
    # Fallback to model prediction
    if not analysis:
        try:
            severity = model_predict_text(text)
            analysis = {
                "sentiment_label": "NEG" if severity > 0.5 else "POS",
                "sentiment_scores": {"NEG": severity, "POS": 1-severity},
                "emotion_label": "sadness" if severity > 0.7 else "neutral",
                "emotion_scores": {"sadness": severity},
                "severity": severity
            }
        except Exception as e:
            logger.error(f"Analysis error: {e}")
            return jsonify({"error": "Analysis failed"}), 500
    
    # If crisis detected, override sentiment analysis
    if is_crisis:
        analysis["sentiment_label"] = "NEG"
        analysis["severity"] = max(0.9, analysis.get("severity", 0.9))  # Force high severity
        logger.warning(f"CRISIS OVERRIDE: Forcing negative sentiment and high severity for: {text}")
    
    # Generate suggestions
    suggestions_data = generate_clinical_suggestions(analysis["severity"], is_crisis)
    suggestions = [s["text"] for s in suggestions_data]
    
    response = {
        "text": text,
        "analysis": analysis,
        "suggestions": suggestions,
        "is_crisis": is_crisis,
        "timestamp": datetime.utcnow().isoformat(),
        "disclaimer": DISCLAIMER
    }
    
    return jsonify(response)

@app.route("/translate", methods=["POST"])
@limiter.limit("30 per minute")
def translate():
    data = request.get_json()
    if not data or "text" not in data:
        return jsonify({"error": "Missing 'text' field"}), 400

    tamil_text = sanitize_input(data["text"])
    if not tamil_text:
        return jsonify({"error": "Empty text provided"}), 400

    try:
        english_text, method_used = translate_tamil_to_english(tamil_text)
        
        if not english_text:
            return jsonify({"error": "Translation service unavailable"}), 503
        
        response = {
            "original_text": tamil_text,
            "translated_text": english_text,
            "source_language": "ta",
            "target_language": "en",
            "method": method_used,
            "timestamp": datetime.utcnow().isoformat()
        }
        
        return jsonify(response)
        
    except Exception as e:
        logger.error(f"Translation error: {e}")
        return jsonify({"error": "Translation failed"}), 500

@app.route("/speak", methods=["POST"])
@limiter.limit("10 per minute")
def speak():
    data = request.get_json()
    if not data or "text" not in data:
        return jsonify({"error": "Missing 'text' field"}), 400

    text = sanitize_input(data["text"])
    format_type = data.get("format", "mp3")
    
    if not text:
        return jsonify({"error": "Empty text provided"}), 400

    try:
        audio_buffer = generate_tts_audio(text, format_type)
        
        if not audio_buffer:
            return jsonify({"error": "TTS service unavailable"}), 503
        
        return send_file(
            audio_buffer,
            mimetype="audio/mpeg",
            as_attachment=True,
            download_name=f"speech_{int(time.time())}.mp3"
        )
        
    except Exception as e:
        logger.error(f"TTS error: {e}")
        return jsonify({"error": "TTS generation failed"}), 500

@app.errorhandler(429)
def rate_limit_handler(e):
    return jsonify({"error": "Rate limit exceeded, please slow down"}), 429

@app.errorhandler(500)
def internal_error_handler(e):
    return jsonify({"error": "Internal server error"}), 500

if __name__ == "__main__":
    try:
        port = int(os.environ.get("PORT", 5000))
        logger.info(f"Starting AI Phycartist backend on port {port}")
        app.run(host="0.0.0.0", port=port, debug=True)
    except Exception as e:
        logger.exception("Failed to start application")
        raise