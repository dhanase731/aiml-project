// Speech Recognition Module
class SpeechToText {
  constructor() {
    this.recognition = null;
    this.isListening = false;
    this.isSupported = false;
    this.onResult = null;
    this.onError = null;
    this.onStatusChange = null;
    
    this.init();
  }

  init() {
    // Check browser support
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.recognition = new SpeechRecognition();
      this.isSupported = true;
      this.setupRecognition();
    } else {
      this.isSupported = false;
      console.warn('Speech recognition not supported in this browser');
    }
  }

  setupRecognition() {
    if (!this.recognition) return;

    // Configuration
    this.recognition.continuous = false;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';
    this.recognition.maxAlternatives = 1;

    // Event handlers
    this.recognition.onstart = () => {
      this.isListening = true;
      console.log('Speech recognition started');
      this.updateStatus('🎤 Listening... Speak clearly');
    };

    this.recognition.onresult = (event) => {
      let transcript = '';
      let isFinal = false;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          isFinal = true;
        }
      }

      // Callback with results
      if (this.onResult) {
        this.onResult({
          transcript: transcript.trim(),
          isFinal: isFinal,
          confidence: event.results[0] ? event.results[0][0].confidence : 0
        });
      }

      if (isFinal) {
        this.updateStatus(`✅ Speech captured: "${transcript.substring(0, 30)}..."`);
      }
    };

    this.recognition.onend = () => {
      this.isListening = false;
      console.log('Speech recognition ended');
      this.updateStatus('');
    };

    this.recognition.onerror = (event) => {
      this.isListening = false;
      console.error('Speech recognition error:', event.error);
      
      let errorMsg = 'Speech recognition error';
      switch(event.error) {
        case 'no-speech':
          errorMsg = '❌ No speech detected. Try again.';
          break;
        case 'audio-capture':
          errorMsg = '❌ Microphone not accessible';
          break;
        case 'not-allowed':
          errorMsg = '❌ Microphone permission denied';
          break;
        case 'network':
          errorMsg = '❌ Network error occurred';
          break;
        case 'aborted':
          errorMsg = '🛑 Speech recognition aborted';
          break;
        default:
          errorMsg = `❌ ${event.error}`;
      }

      if (this.onError) {
        this.onError(errorMsg);
      }
      this.updateStatus(errorMsg);
    };
  }

  start() {
    if (!this.isSupported) {
      const msg = '❌ Speech recognition not supported in this browser';
      if (this.onError) this.onError(msg);
      return false;
    }

    if (this.isListening) {
      this.stop();
      return false;
    }

    try {
      this.recognition.start();
      return true;
    } catch (error) {
      console.error('Failed to start speech recognition:', error);
      const msg = '❌ Failed to start microphone';
      if (this.onError) this.onError(msg);
      this.updateStatus(msg);
      return false;
    }
  }

  stop() {
    if (this.recognition && this.isListening) {
      this.recognition.stop();
      this.updateStatus('🛑 Stopped listening');
    }
  }

  toggle() {
    return this.isListening ? this.stop() : this.start();
  }

  updateStatus(message) {
    if (this.onStatusChange) {
      this.onStatusChange(message);
    }
  }

  // Set callback functions
  setOnResult(callback) {
    this.onResult = callback;
  }

  setOnError(callback) {
    this.onError = callback;
  }

  setOnStatusChange(callback) {
    this.onStatusChange = callback;
  }

  // Get current state
  getState() {
    return {
      isSupported: this.isSupported,
      isListening: this.isListening
    };
  }

  // Change language
  setLanguage(lang) {
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  // Get supported languages (common ones)
  getSupportedLanguages() {
    return [
      { code: 'en-US', name: 'English (US)' },
      { code: 'en-GB', name: 'English (UK)' },
      { code: 'ta-IN', name: 'Tamil' },
      { code: 'es-ES', name: 'Spanish' },
      { code: 'fr-FR', name: 'French' },
      { code: 'de-DE', name: 'German' },
      { code: 'it-IT', name: 'Italian' },
      { code: 'pt-BR', name: 'Portuguese (Brazil)' },
      { code: 'ru-RU', name: 'Russian' },
      { code: 'ja-JP', name: 'Japanese' },
      { code: 'ko-KR', name: 'Korean' },
      { code: 'zh-CN', name: 'Chinese (Mandarin)' }
    ];
  }

  // Translate text from Tamil to English
  async translateTamilToEnglish(tamilText) {
    try {
      const response = await fetch('http://localhost:5000/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: tamilText })
      });
      
      if (!response.ok) {
        throw new Error(`Translation failed: ${response.status}`);
      }
      
      const data = await response.json();
      return {
        success: true,
        originalText: data.original_text,
        translatedText: data.translated_text,
        method: data.method
      };
    } catch (error) {
      console.error('Translation error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

// Export for use in other files
window.SpeechToText = SpeechToText;