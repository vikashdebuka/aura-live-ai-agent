'use strict';

const LANGUAGES = Object.freeze({
  'en-IN': { code: 'en-IN', name: 'English', native: 'English', speechPrompt: 'Reply in clear, natural English.' },
  'en-US': { code: 'en-US', name: 'English (US)', native: 'English', speechPrompt: 'Reply in clear, natural English.' },
  'hi-IN': {
    code: 'hi-IN',
    name: 'Hindi',
    native: 'हिन्दी',
    speechPrompt: 'The user is speaking Hindi. Reply warmly and naturally in Hindi (Devanagari script) unless they use Romanized Hinglish, in which case mirror natural conversational Hinglish/Hindi.'
  },
  'hi-Latn': {
    code: 'hi-IN',
    name: 'Hinglish',
    native: 'Hinglish',
    speechPrompt: 'The user is speaking Hinglish (Hindi written in English letters). Reply naturally in friendly conversational Hinglish (easy to read and speak aloud with an Indian voice).'
  },
  'bn-IN': { code: 'bn-IN', name: 'Bengali', native: 'বাংলা', speechPrompt: 'Reply warmly and naturally in Bengali (বাংলা).' },
  'ta-IN': { code: 'ta-IN', name: 'Tamil', native: 'தமிழ்', speechPrompt: 'Reply warmly and naturally in Tamil (தமிழ்).' },
  'te-IN': { code: 'te-IN', name: 'Telugu', native: 'తెలుగు', speechPrompt: 'Reply warmly and naturally in Telugu (తెలుగు).' },
  'mr-IN': { code: 'mr-IN', name: 'Marathi', native: 'मराठी', speechPrompt: 'Reply warmly and naturally in Marathi (मराठी).' },
  'gu-IN': { code: 'gu-IN', name: 'Gujarati', native: 'ગુજરાતી', speechPrompt: 'Reply warmly and naturally in Gujarati (ગુજરાતી).' },
  'kn-IN': { code: 'kn-IN', name: 'Kannada', native: 'ಕನ್ನಡ', speechPrompt: 'Reply warmly and naturally in Kannada (ಕನ್ನಡ).' },
  'ml-IN': { code: 'ml-IN', name: 'Malayalam', native: 'മലയാളം', speechPrompt: 'Reply warmly and naturally in Malayalam (മലയാളം).' },
  'pa-IN': { code: 'pa-IN', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speechPrompt: 'Reply warmly and naturally in Punjabi (ਪੰਜਾਬੀ).' },
  'es-ES': { code: 'es-ES', name: 'Spanish', native: 'Español', speechPrompt: 'Reply warmly and naturally in Spanish (Español).' },
  'fr-FR': { code: 'fr-FR', name: 'French', native: 'Français', speechPrompt: 'Reply warmly and naturally in French (Français).' },
  'de-DE': { code: 'de-DE', name: 'German', native: 'Deutsch', speechPrompt: 'Reply warmly and naturally in German (Deutsch).' },
  'pt-BR': { code: 'pt-BR', name: 'Portuguese', native: 'Português', speechPrompt: 'Reply warmly and naturally in Portuguese (Português).' },
  'it-IT': { code: 'it-IT', name: 'Italian', native: 'Italiano', speechPrompt: 'Reply warmly and naturally in Italian (Italiano).' },
  'ar-SA': { code: 'ar-SA', name: 'Arabic', native: 'العربية', speechPrompt: 'Reply warmly and naturally in Arabic (العربية).' },
  'ru-RU': { code: 'ru-RU', name: 'Russian', native: 'Русский', speechPrompt: 'Reply warmly and naturally in Russian (Русский).' },
  'ja-JP': { code: 'ja-JP', name: 'Japanese', native: '日本語', speechPrompt: 'Reply warmly and naturally in Japanese (日本語).' },
  'ko-KR': { code: 'ko-KR', name: 'Korean', native: '한국어', speechPrompt: 'Reply warmly and naturally in Korean (한국어).' },
  'zh-CN': { code: 'zh-CN', name: 'Chinese', native: '中文', speechPrompt: 'Reply warmly and naturally in Simplified Chinese (中文).' },
  'tr-TR': { code: 'tr-TR', name: 'Turkish', native: 'Türkçe', speechPrompt: 'Reply warmly and naturally in Turkish (Türkçe).' },
  'id-ID': { code: 'id-ID', name: 'Indonesian', native: 'Bahasa Indonesia', speechPrompt: 'Reply warmly and naturally in Indonesian.' }
});

// High-signal Romanized Hinglish words (unambiguous enough to avoid English false positives)
const HINGLISH_KEYWORDS = /\b(?:namaste|namaskar|kaise|kaisi|kaisa|kya|haal|bhai|yaar|dost|batao|bata|karo|karna|kardo|kar\s+do|dikhao|sunao|bajao|chalao|lagao|laga\s+do|daalo|daal\s+do|hatao|saaf|aaj|kal|subah|raat|sham|shaam|samay|waqt|mausam|barish|garmi|sardi|khabrein|khabar|samachar|gaana|gana|sangeet|madad|shukriya|dhanyawad|alvida|ruko|chup|suno|accha|achha|theek|thik|nahi|nahin|haan|bahut|thoda|abhi|mera|meri|mere|tum|aap|mujhe|hum|hamara|mein|hai|hain|hua|hui|chahiye|baje|doodh|sabzi|chawal|suprabhat|shubh)\b/i;

const MARATHI_HINTS = /[ळ]|[क-ह]ाहे|[क-ह]ाय\b|नमस्कार|कसे आहात|आजचे/;
const SPANISH_HINTS = /[ñ¿¡]|\b(?:hola|buenos días|buenas noches|qué|cómo|tiempo|clima|noticias|pon|reproduce|gracias|adiós|ayuda)\b/i;
const FRENCH_HINTS = /\b(?:bonjour|bonsoir|salut|merci|météo|actualités|quelle|heure|alarme|aide|au revoir|joue|comment)\b|[çœ]/i;
const GERMAN_HINTS = /[ßäöü]|\b(?:hallo|guten morgen|gute nacht|wie|wetter|nachrichten|wecker|hilfe|danke|tschüss|spiele|zeit)\b/i;
const PORTUGUESE_HINTS = /[ãõ]|\b(?:olá|obrigado|obrigada|bom dia|boa noite|clima|notícias|alarme|ajuda|tchau)\b/i;
const ITALIAN_HINTS = /\b(?:ciao|buongiorno|buonanotte|grazie|meteo|notizie|sveglia|aiuto|arrivederci|come stai)\b/i;
const INDONESIAN_HINTS = /\b(?:halo|selamat pagi|selamat malam|cuaca|berita|terima kasih|bantuan|tolong|lagu|alarm)\b/i;
const TURKISH_HINTS = /[ğışçöü]|\b(?:merhaba|günaydın|iyi geceler|hava|haber|teşekkür|yardım|saat kaç)\b/i;

function detectLanguage(text) {
  const s = String(text || '').trim();
  if (!s) return LANGUAGES['en-IN'];

  // Unicode script detection (instant, 100% accurate!)
  if (/[\u0900-\u097F]/.test(s)) {
    return MARATHI_HINTS.test(s) ? LANGUAGES['mr-IN'] : LANGUAGES['hi-IN'];
  }
  if (/[\u0980-\u09FF]/.test(s)) return LANGUAGES['bn-IN'];
  if (/[\u0B80-\u0BFF]/.test(s)) return LANGUAGES['ta-IN'];
  if (/[\u0C00-\u0C7F]/.test(s)) return LANGUAGES['te-IN'];
  if (/[\u0A80-\u0AFF]/.test(s)) return LANGUAGES['gu-IN'];
  if (/[\u0C80-\u0CFF]/.test(s)) return LANGUAGES['kn-IN'];
  if (/[\u0D00-\u0D7F]/.test(s)) return LANGUAGES['ml-IN'];
  if (/[\u0A00-\u0A7F]/.test(s)) return LANGUAGES['pa-IN'];
  if (/[\u0600-\u06FF]/.test(s)) return LANGUAGES['ar-SA'];
  if (/[\u0400-\u04FF]/.test(s)) return LANGUAGES['ru-RU'];
  if (/[\u3040-\u30FF]/.test(s)) return LANGUAGES['ja-JP'];
  if (/[\uAC00-\uD7AF]/.test(s)) return LANGUAGES['ko-KR'];
  if (/[\u4E00-\u9FFF]/.test(s)) return LANGUAGES['zh-CN'];

  // Latin-script language detection
  if (HINGLISH_KEYWORDS.test(s)) return LANGUAGES['hi-Latn'];
  if (SPANISH_HINTS.test(s)) return LANGUAGES['es-ES'];
  if (FRENCH_HINTS.test(s)) return LANGUAGES['fr-FR'];
  if (GERMAN_HINTS.test(s)) return LANGUAGES['de-DE'];
  if (PORTUGUESE_HINTS.test(s)) return LANGUAGES['pt-BR'];
  if (ITALIAN_HINTS.test(s)) return LANGUAGES['it-IT'];
  if (INDONESIAN_HINTS.test(s)) return LANGUAGES['id-ID'];
  if (TURKISH_HINTS.test(s)) return LANGUAGES['tr-TR'];

  return LANGUAGES['en-IN'];
}

function buildLanguageInstruction(langInfo) {
  const info = langInfo || LANGUAGES['en-IN'];
  return `Language Adaptation Rule: ${info.speechPrompt} Always seamlessly adapt whenever the user switches languages — never ask them to change a setting first.`;
}

function getLocalizedPhrase(key, langInfo, vars = {}) {
  const isHi = langInfo && (langInfo.code === 'hi-IN');
  const isHinglish = langInfo && langInfo.name === 'Hinglish';
  const isEs = langInfo && langInfo.code === 'es-ES';
  const isFr = langInfo && langInfo.code === 'fr-FR';
  const name = vars.name ? `, ${vars.name}` : '';
  const time = vars.time || '';
  const date = vars.date || '';

  const table = {
    greeting: isHi && !isHinglish
      ? `नमस्ते${name}! मैं ऑरा हूँ — आपकी AI असिस्टेंट और क्रिएटिव टीम बॉस। आज क्या करना है?`
      : isHinglish
        ? `Namaste${name}! Main Aura hoon — aapki AI assistant aur team boss. Bataiye aaj kya karein?`
        : isEs
          ? `¡Hola${name}! Soy Aura, tu asistente de IA. ¿En qué te ayudo hoy?`
          : isFr
            ? `Bonjour${name} ! Je suis Aura, ton assistante IA. Que puis-je faire pour toi ?`
            : `Hey${name}! I'm Aura — your everyday AI assistant, marketing studio, and coding boss. What should we do first?`,
    time: isHi && !isHinglish
      ? `अभी समय ${time} है।`
      : isHinglish
        ? `Abhi ${time} baje hain.`
        : isEs
          ? `Son las ${time}.`
          : `It is ${time} right now.`,
    date: isHi && !isHinglish
      ? `आज ${date} है।`
      : isHinglish
        ? `Aaj ${date} hai.`
        : isEs
          ? `Hoy es ${date}.`
          : `Today is ${date}.`,
    thanks: isHi && !isHinglish
      ? 'कोई बात नहीं! मैं हमेशा मदद के लिए तैयार हूँ।'
      : isHinglish
        ? 'Koi baat nahi! Main yahin hoon jab bhi zaroorat ho.'
        : isEs
          ? '¡De nada! Siempre estoy aquí para ayudarte.'
          : 'Anytime! Right here whenever you need me.',
    goodbye: isHi && !isHinglish
      ? 'ठीक है! जब बात करनी हो, "Hey Aura" बोलें या मुझ पर क्लिक करें।'
      : isHinglish
        ? 'Theek hai! Jab baat karni ho, "Hey Aura" boliye ya mujh par click kariye.'
        : 'Okay! Say "Hey Aura" or click me whenever you want to keep chatting.',
    help: isHi && !isHinglish
      ? 'मैं मौसम, न्यूज़, अलार्म, टाइमर, शॉपिंग और टू-डू लिस्ट, करेंसी/यूनिट कन्वर्ज़न, गाने बजाना, मार्केटिंग कैंपेन, प्रोमो वीडियो बनाना और कोडिंग — सब कुछ हिंदी, हिंग्लिश या किसी भी भाषा में कर सकती हूँ!'
      : isHinglish
        ? 'Main weather, news, alarm, timer, shopping/to-do list, currency & unit conversion, music on YouTube/Spotify, marketing campaigns, promo videos, aur full coding sab kar sakti hoon — aur aap jis language mein baat karein usi mein jawab deti hoon!'
        : 'I can check weather & news, set alarms & timers, manage shopping/to-do lists, convert currencies/units, play music, answer quick facts, create marketing campaigns & promo videos with Nova, and build/debug code with my creature team — in ANY language you speak!'
  };

  return table[key] || '';
}

module.exports = {
  LANGUAGES,
  detectLanguage,
  buildLanguageInstruction,
  getLocalizedPhrase
};
