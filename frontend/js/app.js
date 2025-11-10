// Main Application Logic
const API_BASE = 'http://localhost:5000';
let speechToText = null;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initializeApp();
});

function initializeApp() {
  // Check if user is already logged in
  const isLoggedIn = localStorage.getItem('mindcare_logged_in');
  if (isLoggedIn === 'true') {
    const userEmail = localStorage.getItem('mindcare_user_email');
    if (userEmail) {
      document.getElementById('userEmail').textContent = userEmail;
    }
    showMainApp();
  }
  
  // Initialize login form
  initializeLogin();
}

// Login functionality
function initializeLogin() {
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
  }
}

async function handleLogin(e) {
  e.preventDefault();
  
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const loginBtn = document.getElementById('loginBtn');
  const remember = document.getElementById('remember').checked;
  
  // Show loading state
  loginBtn.disabled = true;
  loginBtn.innerHTML = '<div class="spinner"></div><span>Signing In...</span>';
  
  // Simulate authentication (replace with real auth)
  setTimeout(() => {
    if (email && password.length >= 6) {
      // Store login state
      if (remember) {
        localStorage.setItem('mindcare_logged_in', 'true');
        localStorage.setItem('mindcare_user_email', email);
      }
      
      document.getElementById('userEmail').textContent = email;
      showMainApp();
    } else {
      alert('Invalid credentials. Please check your email and password.');
      loginBtn.disabled = false;
      loginBtn.innerHTML = '<span>Sign In</span><i class="fas fa-arrow-right"></i>';
    }
  }, 1500);
}

function togglePassword() {
  const passwordInput = document.getElementById('password');
  const toggleIcon = document.getElementById('passwordToggle');
  
  if (passwordInput.type === 'password') {
    passwordInput.type = 'text';
    toggleIcon.className = 'fas fa-eye-slash';
  } else {
    passwordInput.type = 'password';
    toggleIcon.className = 'fas fa-eye';
  }
}

function showMainApp() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('mainApp').style.display = 'block';
  
  // Initialize speech recognition and other features
  initializeSpeechRecognition();
  testBackendConnection();
}

function logout() {
  localStorage.removeItem('mindcare_logged_in');
  localStorage.removeItem('mindcare_user_email');
  location.reload();
}

// Speech Recognition Integration
function initializeSpeechRecognition() {
  speechToText = new SpeechToText();
  
  const voiceBtn = document.getElementById('voiceBtn');
  const messageInput = document.getElementById('messageInput');
  
  // Set up callbacks
  speechToText.setOnResult(async (result) => {
    if (result.isFinal) {
      let finalText = result.transcript;
      
      // Check if Tamil language is selected and translate
      if (speechToText.recognition && speechToText.recognition.lang === 'ta-IN') {
        showVoiceStatus('🔄 Translating Tamil to English...', 3000);
        const translation = await speechToText.translateTamilToEnglish(finalText);
        
        if (translation.success) {
          messageInput.value = translation.translatedText;
          showVoiceStatus(`✅ Translated: "${translation.originalText}" → "${translation.translatedText}"`, 4000);
        } else {
          messageInput.value = finalText;
          showVoiceStatus('⚠️ Translation failed, using original text', 3000);
        }
      } else {
        messageInput.value = finalText;
      }
      
      setTimeout(() => sendMessage(), 500);
    } else {
      // Show interim results in placeholder
      messageInput.placeholder = `Recognizing: ${result.transcript}`;
    }
  });
  
  speechToText.setOnError((error) => {
    showVoiceStatus(error, 3000);
  });
  
  speechToText.setOnStatusChange((status) => {
    if (status) {
      showVoiceStatus(status, status.includes('❌') ? 3000 : 2000);
    }
  });
  
  // Update button appearance based on support
  const state = speechToText.getState();
  if (state.isSupported) {
    voiceBtn.classList.add('supported');
    voiceBtn.title = 'Voice input available - Click to start';
  } else {
    voiceBtn.classList.add('not-supported');
    voiceBtn.title = 'Speech recognition not supported in this browser';
  }
}

function toggleVoice() {
  if (!speechToText) {
    showVoiceStatus('❌ Speech recognition not initialized', 3000);
    return;
  }
  
  const success = speechToText.toggle();
  updateVoiceButton();
  
  if (!success && !speechToText.getState().isListening) {
    // Reset placeholder if failed to start
    document.getElementById('messageInput').placeholder = 'Describe your current emotional state or concerns...';
  }
}

function updateVoiceButton() {
  const btn = document.getElementById('voiceBtn');
  const icon = btn.querySelector('i');
  const status = document.getElementById('voiceStatus');
  
  if (speechToText && speechToText.getState().isListening) {
    icon.className = 'fas fa-stop';
    btn.classList.add('listening');
    btn.title = 'Stop Listening';
    status.textContent = 'Listening... Speak now';
    status.classList.add('show');
  } else {
    icon.className = 'fas fa-microphone';
    btn.classList.remove('listening');
    btn.title = 'Start Voice Input';
    status.classList.remove('show');
    // Reset placeholder
    document.getElementById('messageInput').placeholder = 'Describe your current emotional state or concerns...';
  }
}

function showVoiceStatus(message, duration = 2000) {
  const status = document.getElementById('voiceStatus');
  status.textContent = message;
  status.classList.add('show');
  
  setTimeout(() => {
    status.classList.remove('show');
  }, duration);
}

// Chat functionality
function handleKeyPress(event) {
  if (event.key === 'Enter') {
    sendMessage();
  }
}

async function sendMessage() {
  const input = document.getElementById('messageInput');
  const message = input.value.trim();
  
  if (!message) return;
  
  // Add user message
  addMessage(message, 'user');
  input.value = '';
  
  // Show loading
  const loadingId = addMessage('Analyzing your emotional state...', 'bot', true);
  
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
    
    // Add bot response
    const suggestions = data.suggestions || [];
    const botMessage = suggestions[0] || "Thank you for sharing. I'm analyzing your emotional state to provide appropriate support.";
    addMessage(botMessage, 'bot');
    
    // Update analysis panel
    updateAnalysisPanel(data);
    
  } catch (error) {
    console.error('Error:', error);
    document.getElementById(loadingId).remove();
    addMessage('I apologize, but I\'m experiencing technical difficulties. Please ensure the system is properly connected and try again.', 'bot');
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
  messageDiv.innerHTML = `
    <div class="message-avatar">${avatar}</div>
    <div class="message-content">
      <div>${text}</div>
      <div class="message-time">${time}</div>
    </div>
  `;
  
  container.appendChild(messageDiv);
  container.scrollTop = container.scrollHeight;
  
  return messageId;
}

function updateAnalysisPanel(data) {
  const analysis = data.analysis || {};
  const suggestions = data.suggestions || [];
  
  const sentiment = analysis.sentiment_label || 'Unknown';
  const emotion = analysis.emotion_label || 'Unknown';
  const severity = analysis.severity || 0;
  const severityPercent = (severity * 100).toFixed(1);
  
  // Determine severity level and color
  let severityClass = 'severity-low';
  let severityLabel = 'Low';
  if (severity > 0.6) {
    severityClass = 'severity-high';
    severityLabel = 'High';
  } else if (severity > 0.3) {
    severityClass = 'severity-medium';
    severityLabel = 'Medium';
  }
  
  // Update analysis content
  document.getElementById('analysisContent').innerHTML = `
    <div class="metric-grid">
      <div class="metric-item">
        <div class="metric-value" style="color: var(--primary);">${sentiment}</div>
        <div class="metric-label">Sentiment</div>
      </div>
      <div class="metric-item">
        <div class="metric-value" style="color: var(--success);">${emotion}</div>
        <div class="metric-label">Primary Emotion</div>
      </div>
    </div>
    
    <div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
        <span style="font-weight: 500;">Severity Level</span>
        <span style="font-weight: 600; color: var(--${severityClass.replace('severity-', '')});">${severityPercent}% (${severityLabel})</span>
      </div>
      <div class="severity-bar">
        <div class="severity-fill ${severityClass}" style="width: ${severityPercent}%"></div>
      </div>
    </div>
  `;
  
  // Update suggestions content
  if (suggestions.length > 0) {
    document.getElementById('suggestionsContent').innerHTML = `
      <ul class="suggestions-list">
        ${suggestions.map(s => `<li class="suggestion-item">${s}</li>`).join('')}
      </ul>
    `;
  }
}

function showError(message) {
  const container = document.getElementById('messagesContainer');
  const errorDiv = document.createElement('div');
  errorDiv.className = 'error-message';
  errorDiv.innerHTML = `<i class="fas fa-exclamation-triangle"></i> ${message}`;
  container.appendChild(errorDiv);
  container.scrollTop = container.scrollHeight;
}

// Backend connection test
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