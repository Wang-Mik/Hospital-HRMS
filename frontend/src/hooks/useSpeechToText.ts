import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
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
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const getSpeechRecognitionCtor = (): SpeechRecognitionConstructor | null => {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
};

export interface SpeechUpdate {
  finalChunk: string;
  interimChunk: string;
}

export interface UseSpeechToTextOptions {
  lang: string;
  onSpeechUpdate: (update: SpeechUpdate) => void;
  onSessionCommit?: () => void;
}

export interface UseSpeechToTextResult {
  isSupported: boolean;
  isListening: boolean;
  errorCode: string | null;
  toggle: () => void;
  stop: () => void;
}

const FATAL_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'audio-capture'
]);

export function useSpeechToText({
  lang,
  onSpeechUpdate,
  onSessionCommit
}: UseSpeechToTextOptions): UseSpeechToTextResult {
  const [isSupported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [isListening, setIsListening] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const onUpdateRef = useRef(onSpeechUpdate);
  const onCommitRef = useRef(onSessionCommit);

  useEffect(() => {
    onUpdateRef.current = onSpeechUpdate;
  }, [onSpeechUpdate]);

  useEffect(() => {
    onCommitRef.current = onSessionCommit;
  }, [onSessionCommit]);

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    setIsListening(false);
    onCommitRef.current?.();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors when recognition has already ended
      }
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    stop();
    setErrorCode(null);
    shouldListenRef.current = true;

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          finalChunk += transcript;
        } else {
          interimChunk += transcript;
        }
      }

      onUpdateRef.current({
        finalChunk: finalChunk.trim(),
        interimChunk: interimChunk.trim()
      });
    };

    recognition.onerror = (event) => {
      setErrorCode(event.error || 'unknown');
      if (FATAL_ERRORS.has(event.error)) {
        shouldListenRef.current = false;
        setIsListening(false);
        onCommitRef.current?.();
      }
    };

    recognition.onend = () => {
      // Lock any still-interim text into the textarea before restart or finish
      onCommitRef.current?.();
      if (shouldListenRef.current && recognitionRef.current === recognition) {
        try {
          recognition.start();
          return;
        } catch {
          shouldListenRef.current = false;
        }
      }
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      shouldListenRef.current = false;
      recognitionRef.current = null;
      setIsListening(false);
      setErrorCode('start-failed');
    }
  }, [lang, stop]);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      start();
    }
  }, [isListening, start, stop]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    isSupported,
    isListening,
    errorCode,
    toggle,
    stop
  };
}
