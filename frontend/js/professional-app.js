// Professional AI Phycartist Application
const API_BASE = 'http://localhost:5000';
let speechToText = null;
let isListening = false;
let isTamilMode = false;
let sessionData = [];
let currentSession = null;

// Initialize application
document.addEventListener('DOMContentLoaded', () => {
  initializeApp();
});

function initializeApp() {
  console.log('Initializing AI Phycartist Professional...');
  
  // Initialize speech recognition
  initializeSpeechRecognition();
  
  // Test backend connection
  testBackendConnection();
  
  // Initialize session
  startNewSession();
  
  // Setup event listeners
  setupEventListeners();
  
  console.log('Application initialized successfully');
}

function setupEventListeners() {
  // Message input enter key
  document.getElementById('messageInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      sendMessage();
    }
  });
  
  // Voice indicator click
  document.getElementById('voiceIndicator').addEventListener('click', toggleVoice);
}

// Speech Recognition
function initializeSpeechRecognition() {
  if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    speechToText = new SpeechRecognition();
    
    speechToText.continuous = false;
    speechToText.interimResults = true;
    speechToText.lang = isTamilMode ? 'ta-IN' : 'en-US';
    
    speechToText.onstart = () => {
      isListening = true;
      updateVoiceUI();
      showVoiceIndicator('🎤 Listening... Speak clearly');
    };
    
    speechToText.onresult = async (event) => {
      let transcript = '';
      let isFinal = false;
      
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          isFinal = true;
        }
      }
      
      if (isFinal) {
        let finalText = transcript.trim();
        
        // Handle Tamil translation
        if (isTamilMode) {
          showVoiceIndicator('🔄 Translating Tamil to English...');
          const translation = await translateTamilToEnglish(finalText);
          
          if (translation.success) {
            document.getElementById('messageInput').value = translation.translatedText;
            showTranslation(finalText, translation.translatedText);
            showVoiceIndicator(`✅ Translated: "${finalText}" → "${translation.translatedText}"`);
          } else {
            document.getElementById('messageInput').value = finalText;
            showVoiceIndicator('⚠️ Translation failed, using original text');
          }
        } else {
          document.getElementById('messageInput').value = finalText;
          showVoiceIndicator(`✅ Speech captured: "${finalText}"`);
        }
        
        setTimeout(() => sendMessage(), 1000);
      } else {
        // Show interim results
        document.getElementById('messageInput').placeholder = `Recognizing: ${transcript}`;
      }
    };
    
    speechToText.onend = () => {
      isListening = false;
      updateVoiceUI();
      hideVoiceIndicator();
      document.getElementById('messageInput').placeholder = 'Share your thoughts or speak using the microphone...';
    };
    
    speechToText.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      isListening = false;
      updateVoiceUI();
      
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
        default:
          errorMsg = `❌ ${event.error}`;
      }
      
      showVoiceIndicator(errorMsg);
      setTimeout(hideVoiceIndicator, 3000);
    };
    
    console.log('Speech recognition initialized');
  } else {
    console.warn('Speech recognition not supported');
  }
}

function toggleVoice() {
  if (!speechToText) {
    showVoiceIndicator('❌ Speech recognition not supported');
    setTimeout(hideVoiceIndicator, 3000);
    return;
  }
  
  if (isListening) {
    speechToText.stop();
  } else {
    speechToText.lang = isTamilMode ? 'ta-IN' : 'en-US';
    speechToText.start();
  }
}

function updateVoiceUI() {
  const voiceBtn = document.getElementById('voiceBtn');
  const icon = voiceBtn.querySelector('i');
  
  if (isListening) {
    voiceBtn.classList.add('active');
    icon.className = 'fas fa-stop';
  } else {
    voiceBtn.classList.remove('active');
    icon.className = 'fas fa-microphone';
  }
}

function showVoiceIndicator(message) {
  const indicator = document.getElementById('voiceIndicator');
  const status = indicator.querySelector('.voice-status');
  status.textContent = message;
  indicator.classList.add('show');
}

function hideVoiceIndicator() {
  const indicator = document.getElementById('voiceIndicator');
  indicator.classList.remove('show');
}

// Translation
async function translateTamilToEnglish(tamilText) {
  try {
    const response = await fetch(`${API_BASE}/translate`, {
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

function showTranslation(original, translated) {
  const translationCard = document.getElementById('translationCard');
  const display = document.getElementById('translationDisplay');
  
  display.querySelector('.original-text').textContent = `Tamil: ${original}`;
  display.querySelector('.translated-text').textContent = `English: ${translated}`;
  
  translationCard.style.display = 'block';
}

// Language Toggle
function toggleLanguage() {
  isTamilMode = !isTamilMode;
  const langToggle = document.getElementById('langToggle');
  const analysisMode = document.getElementById('analysisMode');
  
  if (isTamilMode) {
    langToggle.textContent = 'English Mode';
    analysisMode.textContent = 'Tamil Mode';
  } else {
    langToggle.textContent = 'Tamil Mode';
    analysisMode.textContent = 'English Mode';
    document.getElementById('translationCard').style.display = 'none';
  }
  
  console.log(`Language mode: ${isTamilMode ? 'Tamil' : 'English'}`);
}

// Chat Functions
async function sendMessage() {
  const input = document.getElementById('messageInput');
  const message = input.value.trim();
  
  if (!message) return;
  
  // Add user message
  addMessage(message, 'user');
  input.value = '';
  
  // Show loading
  const loadingId = addMessage('Analyzing your emotional state...', 'assistant', true);
  
  try {
    const response = await fetch(`${API_BASE}/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: message })
    });
    
    if (!response.ok) {
      throw new Error(`Server error: ${response.status}`);
    }
    
    const data = await response.json();
    
    // Remove loading message
    document.getElementById(loadingId).remove();
    
    // Handle crisis detection
    if (data.is_crisis) {
      showCrisisAlert();
    }
    
    // Add bot response
    const suggestions = data.suggestions || [];
    const botMessage = suggestions[0] || "Thank you for sharing. I'm analyzing your emotional state to provide appropriate support.";
    addMessage(botMessage, 'assistant');
    
    // Update analysis displays
    updateAnalysisDisplays(data);
    
    // Update recommendations
    updateRecommendations(data.suggestions);
    
    // Store session data
    sessionData.push({
      timestamp: new Date().toISOString(),
      userMessage: message,
      analysis: data.analysis,
      suggestions: data.suggestions,
      isCrisis: data.is_crisis
    });
    
  } catch (error) {
    console.error('Error:', error);
    document.getElementById(loadingId).remove();
    addMessage('I apologize, but I\'m experiencing technical difficulties. Please ensure the system is properly connected and try again.', 'assistant');
    showError('Connection failed. Please verify the backend service is running.');
  }
}

function addMessage(text, sender, isLoading = false) {
  const container = document.getElementById('messagesContainer');
  const messageDiv = document.createElement('div');
  const messageId = 'msg-' + Date.now() + Math.random();
  
  const avatar = sender === 'user' ? '<i class="fas fa-user"></i>' : '<i class="fas fa-robot"></i>';
  const time = new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
  
  messageDiv.id = messageId;
  messageDiv.className = `message ${sender} ${isLoading ? 'loading' : ''}`;
  const speakButton = sender === 'assistant' && !isLoading ? 
    `<button class="speak-btn" onclick="speakMessage(this)" title="Listen to message">
       <i class="fas fa-volume-up"></i>
     </button>` : '';
  
  messageDiv.innerHTML = `
    <div class="message-avatar">${avatar}</div>
    <div class="message-content">
      <div class="message-text">${text}</div>
      <div class="message-meta">
        <span class="timestamp">${time}</span>
        <span class="confidence">Confidence: ${isLoading ? '--' : '95'}%</span>
        ${speakButton}
      </div>
    </div>
  `;
  
  container.appendChild(messageDiv);
  container.scrollTop = container.scrollHeight;
  
  return messageId;
}

// Analysis Updates
function updateAnalysisDisplays(data) {
  const analysis = data.analysis || {};
  
  // Update sentiment
  updateSentimentDisplay(analysis.sentiment_label, analysis.sentiment_scores);
  
  // Update emotion
  updateEmotionDisplay(analysis.emotion_label, analysis.emotion_scores);
  
  // Update severity
  updateSeverityDisplay(analysis.severity);
}

function updateSentimentDisplay(label, scores) {
  const display = document.getElementById('sentimentDisplay');
  const confidence = document.getElementById('sentimentConfidence');
  
  const value = display.querySelector('.metric-value');
  const labelEl = display.querySelector('.metric-label');
  
  value.textContent = label || '--';
  labelEl.textContent = label ? `${label} Sentiment` : 'Awaiting Input';
  
  if (scores && scores[label]) {
    const confidencePercent = (scores[label] * 100).toFixed(1);
    confidence.style.width = confidencePercent + '%';
    
    // Color based on sentiment
    if (label === 'POS') {
      confidence.style.background = 'var(--success)';
    } else if (label === 'NEG') {
      confidence.style.background = 'var(--danger)';
    } else {
      confidence.style.background = 'var(--warning)';
    }
  }
}

function updateEmotionDisplay(label, scores) {
  const display = document.getElementById('emotionDisplay');
  const breakdown = document.getElementById('emotionBreakdown');
  
  const value = display.querySelector('.metric-value');
  const labelEl = display.querySelector('.metric-label');
  
  value.textContent = label || '--';
  labelEl.textContent = label ? `Primary: ${label}` : 'Awaiting Input';
  
  // Show emotion breakdown
  if (scores) {
    breakdown.innerHTML = '';
    Object.entries(scores)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3)
      .forEach(([emotion, score]) => {
        const tag = document.createElement('div');
        tag.className = 'emotion-tag';
        tag.textContent = `${emotion}: ${(score * 100).toFixed(1)}%`;
        breakdown.appendChild(tag);
      });
  }
}

function updateSeverityDisplay(severity) {
  const gauge = document.getElementById('severityGauge');
  const label = document.getElementById('severityLabel');
  
  const value = gauge.querySelector('.gauge-value');
  const severityPercent = severity ? (severity * 100).toFixed(1) : 0;
  
  value.textContent = severityPercent + '%';
  
  // Update label and color
  let severityLabel = 'Normal';
  let color = 'var(--success)';
  
  if (severity > 0.7) {
    severityLabel = 'High Risk';
    color = 'var(--danger)';
  } else if (severity > 0.4) {
    severityLabel = 'Moderate';
    color = 'var(--warning)';
  }
  
  label.textContent = severityLabel;
  gauge.style.background = `conic-gradient(${color} ${severityPercent * 3.6}deg, var(--border) 0deg)`;
}

function updateRecommendations(suggestions) {
  const list = document.getElementById('recommendationsList');
  
  if (!suggestions || suggestions.length === 0) {
    list.innerHTML = '<div class="recommendation-placeholder">No specific recommendations at this time</div>';
    return;
  }
  
  list.innerHTML = '';
  suggestions.forEach(suggestion => {
    const item = document.createElement('div');
    item.className = 'recommendation-item';
    item.textContent = suggestion;
    list.appendChild(item);
  });
}

// Crisis Management
function showCrisisAlert() {
  const modal = document.getElementById('crisisModal');
  modal.style.display = 'block';
  
  // Update crisis monitor
  const monitor = document.getElementById('crisisMonitor');
  monitor.innerHTML = `
    <div class="crisis-status alert">
      <i class="fas fa-exclamation-triangle"></i>
      <span>Crisis Alert Active</span>
    </div>
  `;
}

function handleEmergency() {
  alert('Emergency services: 911\nCrisis Lifeline: 988');
}

function showHotlines() {
  alert('Crisis Support:\n• National Suicide Prevention Lifeline: 988\n• Crisis Text Line: Text HOME to 741741\n• SAMHSA Helpline: 1-800-662-4357');
}

function acknowledgeCrisis() {
  document.getElementById('crisisModal').style.display = 'none';
}

// Session Management
function startNewSession() {
  currentSession = {
    id: Date.now(),
    startTime: new Date().toISOString(),
    messages: [],
    analysis: []
  };
  
  sessionData = [];
  
  // Clear displays
  document.getElementById('messagesContainer').innerHTML = `
    <div class="message assistant">
      <div class="message-avatar">
        <i class="fas fa-robot"></i>
      </div>
      <div class="message-content">
        <div class="message-text">
          Welcome to AI Phycartist Professional. I'm here to provide comprehensive mental health assessment and support. Please share your thoughts, feelings, or concerns. You can communicate in English or Tamil.
        </div>
        <div class="message-meta">
          <span class="timestamp">System initialized</span>
          <span class="confidence">Confidence: 100%</span>
        </div>
      </div>
    </div>
  `;
  
  console.log('New session started:', currentSession.id);
}

function exportSession() {
  if (sessionData.length === 0) {
    alert('No session data to export');
    return;
  }
  
  const exportData = {
    sessionId: currentSession.id,
    startTime: currentSession.startTime,
    endTime: new Date().toISOString(),
    data: sessionData,
    summary: {
      totalMessages: sessionData.length,
      crisisAlerts: sessionData.filter(d => d.isCrisis).length,
      averageSeverity: sessionData.reduce((sum, d) => sum + (d.analysis?.severity || 0), 0) / sessionData.length
    }
  };
  
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-phycartist-session-${currentSession.id}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Utility Functions
async function testBackendConnection() {
  try {
    const response = await fetch(`${API_BASE}/`);
    const data = await response.json();
    console.log('Backend connected:', data.message);
  } catch (error) {
    console.error('Backend connection failed:', error);
    showError('System connection warning: Backend service may be offline. Please contact system administrator.');
  }
}

function showError(message) {
  console.error(message);
  // Could add toast notification here
}

// Text-to-Speech Functions
async function speakMessage(button) {
  const messageText = button.closest('.message-content').querySelector('.message-text').textContent;
  
  if (!messageText) return;
  
  // Visual feedback
  const icon = button.querySelector('i');
  const originalClass = icon.className;
  
  button.classList.add('speaking');
  icon.className = 'fas fa-spinner fa-spin';
  button.disabled = true;
  
  try {
    // Try backend TTS first
    const response = await fetch(`${API_BASE}/speak`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: messageText })
    });
    
    if (response.ok) {
      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);
      
      audio.onended = () => {
        button.classList.remove('speaking');
        icon.className = originalClass;
        button.disabled = false;
        URL.revokeObjectURL(audioUrl);
      };
      
      audio.onerror = () => {
        fallbackToWebSpeech(messageText, button, icon, originalClass);
      };
      
      await audio.play();
    } else {
      throw new Error('Backend TTS failed');
    }
  } catch (error) {
    console.log('Backend TTS failed, using browser speech:', error);
    fallbackToWebSpeech(messageText, button, icon, originalClass);
  }
}

function fallbackToWebSpeech(text, button, icon, originalClass) {
  if ('speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.9;
    utterance.pitch = 1;
    utterance.volume = 0.8;
    
    utterance.onend = () => {
      button.classList.remove('speaking');
      icon.className = originalClass;
      button.disabled = false;
    };
    
    utterance.onerror = () => {
      button.classList.remove('speaking');
      icon.className = originalClass;
      button.disabled = false;
      showError('Text-to-speech not available');
    };
    
    speechSynthesis.speak(utterance);
  } else {
    button.classList.remove('speaking');
    icon.className = originalClass;
    button.disabled = false;
    showError('Text-to-speech not supported in this browser');
  }
}

function logout() {
  if (confirm('Are you sure you want to logout? Unsaved session data will be lost.')) {
    window.location.reload();
  }
}