import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Strips markdown formatting, emojis, and code backticks so TTS sounds natural.
 */
export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/[•|*_#`~]/g, ' ')
    .replace(/₹\s*(\d+)/g, '$1 rupees')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function stopSpeaking() {
  if (!isTtsSupported()) return;
  window.speechSynthesis.cancel();
}

export function speakText(raw: string, onEnd?: () => void) {
  if (!isTtsSupported()) return;
  stopSpeaking();
  const text = cleanTextForSpeech(raw);
  if (!text) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-IN';
  utterance.rate = 1.02;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function useVoiceInput(options: {
  onFinalTranscript: (text: string) => void;
  lang?: string;
}) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalCallbackRef = useRef(options.onFinalTranscript);
  finalCallbackRef.current = options.onFinalTranscript;

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore if already stopped
    }
    setListening(false);
    setInterim('');
  }, []);

  const toggle = useCallback(() => {
    setError('');
    if (listening) {
      stop();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    const rec = new Ctor();
    rec.lang = options.lang ?? 'en-IN';
    rec.continuous = false;
    rec.interimResults = true;
    recognitionRef.current = rec;

    let finalBuffer = '';

    rec.onresult = (event) => {
      let interimBuffer = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript ?? '';
        if (res.isFinal) finalBuffer += txt;
        else interimBuffer += txt;
      }
      setInterim(interimBuffer.trim());
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone permission denied. Please allow mic access and try again.');
      } else if (event.error === 'no-speech') {
        setError('No speech detected. Try speaking closer to the mic.');
      } else {
        setError(`Voice error: ${event.error}`);
      }
      setListening(false);
      setInterim('');
    };

    rec.onend = () => {
      setListening(false);
      setInterim('');
      const cleaned = finalBuffer.trim();
      if (cleaned) {
        finalCallbackRef.current(cleaned);
      }
    };

    try {
      stopSpeaking();
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Unable to start microphone.');
    }
  }, [listening, options.lang, stop]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  return { supported, listening, interim, error, toggle, stop, clearError: () => setError('') };
}
