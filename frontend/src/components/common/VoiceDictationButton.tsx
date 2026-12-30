import React, { useCallback, useEffect, useRef } from 'react';
import { Mic, Square } from 'lucide-react';
import { SpeechUpdate, useSpeechToText } from '../../hooks/useSpeechToText';
import { useTranslation } from '../../i18n/useTranslation';

export function appendSpeechText(prev: string, chunk: string): string {
  const cleaned = chunk.trim();
  if (!cleaned) return prev;
  if (!prev) return cleaned;
  return /\s$/.test(prev) ? `${prev}${cleaned}` : `${prev} ${cleaned}`;
}

interface VoiceDictationButtonProps {
  value: string;
  onChange: (nextValue: string) => void;
  onError?: (errorMessage: string | null) => void;
  active?: boolean;
  disabled?: boolean;
}

export const VoiceDictationButton: React.FC<VoiceDictationButtonProps> = ({
  value,
  onChange,
  onError,
  active = true,
  disabled = false
}) => {
  const { t, lang } = useTranslation();
  const recognitionLang = lang === 'en' ? 'en-US' : 'vi-VN';

  const valueRef = useRef(value);
  valueRef.current = value;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const insertedInterimRef = useRef('');

  const handleSpeechUpdate = useCallback(({ finalChunk, interimChunk }: SpeechUpdate) => {
    let base = valueRef.current;
    const prevInserted = insertedInterimRef.current;
    if (prevInserted && base.endsWith(prevInserted)) {
      base = base.slice(0, base.length - prevInserted.length);
    }

    let nextText = base;
    if (finalChunk) {
      nextText = appendSpeechText(nextText, finalChunk);
    }

    let nextInserted = '';
    if (interimChunk) {
      const withInterim = appendSpeechText(nextText, interimChunk);
      nextInserted = withInterim.slice(nextText.length);
      nextText = withInterim;
    }

    insertedInterimRef.current = nextInserted;
    valueRef.current = nextText;
    onChangeRef.current(nextText);
  }, []);

  const handleSessionCommit = useCallback(() => {
    insertedInterimRef.current = '';
  }, []);

  const {
    isSupported,
    isListening,
    errorCode,
    toggle,
    stop
  } = useSpeechToText({
    lang: recognitionLang,
    onSpeechUpdate: handleSpeechUpdate,
    onSessionCommit: handleSessionCommit
  });

  useEffect(() => {
    if (!active && isListening) {
      stop();
    }
  }, [active, isListening, stop]);

  useEffect(() => {
    if (!onError) return;
    let errorMessage: string | null = null;
    if (errorCode === 'not-allowed' || errorCode === 'service-not-allowed') {
      errorMessage = t('voice.error_permission', 'Chưa được cấp quyền micro trên trình duyệt.');
    } else if (errorCode === 'audio-capture') {
      errorMessage = t('voice.error_no_mic', 'Không tìm thấy thiết bị micro.');
    } else if (errorCode === 'network') {
      errorMessage = t('voice.error_network', 'Lỗi mạng khi nhận dạng giọng nói.');
    } else if (errorCode && errorCode !== 'no-speech' && errorCode !== 'aborted') {
      errorMessage = t('voice.error_generic', 'Không thể nhận dạng giọng nói. Vui lòng thử lại.');
    }
    onError(errorMessage);
  }, [errorCode, onError, t]);

  if (!isSupported) {
    return null;
  }

  return (
    <button
      type="button"
      className={`btn btn-sm d-inline-flex align-items-center gap-1 py-0.5 px-2 rounded-pill ${
        isListening ? 'btn-danger' : 'btn-outline-secondary'
      }`}
      style={{ fontSize: '12px' }}
      disabled={disabled}
      aria-pressed={isListening}
      aria-label={
        isListening
          ? t('voice.stop_label', 'Dừng chuyển giọng nói thành văn bản')
          : t('voice.start_label', 'Chuyển giọng nói thành văn bản')
      }
      title={
        isListening
          ? t('voice.stop_label', 'Dừng chuyển giọng nói thành văn bản')
          : t('voice.start_label', 'Chuyển giọng nói thành văn bản')
      }
      onClick={toggle}
    >
      {isListening ? <Square size={12} /> : <Mic size={12} />}
      <span>
        {isListening
          ? t('voice.stop_btn', 'Dừng ghi')
          : t('voice.start_btn', 'Ghi âm')}
      </span>
    </button>
  );
};

export default VoiceDictationButton;
