import math
import numpy as np

LIKERT_MAP_5 = [
    (0.0, 0.2, "Very Positive"),
    (0.2, 0.4, "Positive"),
    (0.4, 0.6, "Neutral"),
    (0.6, 0.8, "Negative"),
    (0.8, 1.0, "Very Negative"),
]

def predict_distress(text, model=None):
    """
    Return distress float in [0,1]. If model provided (sklearn pipeline),
    use predict_proba for negative class; otherwise simple heuristic.
    """
    t = text[:1000]
    if model is not None:
        try:
            if hasattr(model, "predict_proba"):
                probs = model.predict_proba([t])
                # assume class 1 is negative
                if probs.shape[1] == 2:
                    neg = float(probs[0,1])
                    return max(0.0, min(1.0, neg))
            # fall back to predict numeric labels
            pred = model.predict([t])[0]
            try:
                val = float(pred)
                return max(0.0, min(1.0, val/ (getattr(model, 'classes_', [4])[-1] or 4)))
            except Exception:
                pass
        except Exception:
            pass
    # heuristic: simple keyword matching
    neg_words = ["sad","depress","anx","hopeless","hate","angry","stressed"]
    pos_words = ["happy","good","love","excited","great","fantastic"]
    score = 0.5
    txt = t.lower()
    for w in neg_words:
        if w in txt:
            score += 0.12
    for w in pos_words:
        if w in txt:
            score -= 0.12
    score = max(0.0, min(1.0, score))
    return score

def likert_label(distress):
    for a,b,label in LIKERT_MAP_5:
        if a <= distress <= b:
            return label
    return "Unknown"

def generate_suggestions(distress):
    if distress < 0.25:
        return [{"type":"joke","text":"Why don't scientists trust atoms? They make up everything! 😂"},
                {"type":"activity","text":"Take 2 deep breaths — inhale 4s, hold 4s, exhale 4s."}]
    if distress < 0.5:
        return [{"type":"breathing","text":"Try 4-4-4 breathing for 2 minutes."},
                {"type":"walk","text":"Take a 10-minute walk."}]
    if distress < 0.75:
        return [{"type":"cbt","text":"Write down 3 things that went well today."},
                {"type":"breathing","text":"Guided breathing for 3 minutes."}]
    return [{"type":"professional","text":"Distress is high. Consider contacting a professional. Use the Escalate button to contact help."}]
