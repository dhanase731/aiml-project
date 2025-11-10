import io
try:
    from gtts import gTTS
except Exception:
    gTTS = None

def synthesize_tts_bytes(text, fmt="mp3"):
    """
    Return audio bytes (mp3) or None on failure.
    Uses gTTS if available.
    """
    if gTTS is None:
        return None
    try:
        t = gTTS(text)
        bio = io.BytesIO()
        t.write_to_fp(bio)
        bio.seek(0)
        return bio.read()
    except Exception:
        return None
