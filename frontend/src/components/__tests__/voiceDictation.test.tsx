import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import {
  VoiceDictationButton,
  appendSpeechText
} from '../common/VoiceDictationButton';

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];

  lang = '';
  continuous = false;
  interimResults = false;
  onresult: ((event: any) => void) | null = null;
  onerror: ((event: any) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }
}

const Harness: React.FC<{ initialValue?: string; active?: boolean }> = ({
  initialValue = '',
  active = true
}) => {
  const [notes, setNotes] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <VoiceDictationButton
        active={active}
        value={notes}
        onChange={setNotes}
        onError={setError}
      />
      <textarea
        aria-label="notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      {error && <div role="alert">{error}</div>}
    </div>
  );
};

describe('VoiceDictationButton (Web Speech API STT)', () => {
  const originalSR = (window as any).SpeechRecognition;
  const originalWebkitSR = (window as any).webkitSpeechRecognition;

  beforeEach(() => {
    MockSpeechRecognition.instances = [];
    delete (window as any).SpeechRecognition;
    delete (window as any).webkitSpeechRecognition;
  });

  afterEach(() => {
    if (originalSR) {
      (window as any).SpeechRecognition = originalSR;
    } else {
      delete (window as any).SpeechRecognition;
    }
    if (originalWebkitSR) {
      (window as any).webkitSpeechRecognition = originalWebkitSR;
    } else {
      delete (window as any).webkitSpeechRecognition;
    }
  });

  it('automatically hides when browser does not support SpeechRecognition', () => {
    render(<Harness />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders exactly one STT button when supported via webkitSpeechRecognition', () => {
    (window as any).webkitSpeechRecognition = MockSpeechRecognition;
    render(<Harness />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
  });

  it('writes interim and final Vietnamese speech directly into the textarea without losing text on stop', () => {
    (window as any).SpeechRecognition = MockSpeechRecognition;
    render(<Harness initialValue={'SBAR:\n'} />);

    const btn = screen.getByRole('button');
    const textarea = screen.getByLabelText('notes') as HTMLTextAreaElement;
    fireEvent.click(btn);

    expect(MockSpeechRecognition.instances).toHaveLength(1);
    const rec = MockSpeechRecognition.instances[0];
    expect(rec.lang).toBe('vi-VN');
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);

    // 1. Interim phrase appears live inside the textarea
    act(() => {
      rec.onresult?.({
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'bệnh nhân giường' }], {
            isFinal: false,
            length: 1
          })
        ]
      });
    });
    expect(textarea.value).toBe('SBAR:\nbệnh nhân giường');

    // 2. Refined interim replaces previous interim cleanly
    act(() => {
      rec.onresult?.({
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'bệnh nhân giường 4' }], {
            isFinal: false,
            length: 1
          })
        ]
      });
    });
    expect(textarea.value).toBe('SBAR:\nbệnh nhân giường 4');

    // 3. Final phrase + new interim phrase merge smoothly
    act(() => {
      rec.onresult?.({
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'bệnh nhân giường 4 ổn' }], {
            isFinal: true,
            length: 1
          }),
          Object.assign([{ transcript: 'SpO2 98%' }], {
            isFinal: false,
            length: 1
          })
        ]
      });
    });
    expect(textarea.value).toBe('SBAR:\nbệnh nhân giường 4 ổn SpO2 98%');

    // 4. Stopping while the last phrase is still interim keeps it in the textarea
    fireEvent.click(btn);
    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(textarea.value).toBe('SBAR:\nbệnh nhân giường 4 ổn SpO2 98%');

    // 5. Starting a second dictation session appends cleanly after committed text
    fireEvent.click(btn);
    const rec2 = MockSpeechRecognition.instances[1];
    act(() => {
      rec2.onresult?.({
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'theo dõi tiếp' }], {
            isFinal: true,
            length: 1
          })
        ]
      });
    });
    expect(textarea.value).toBe('SBAR:\nbệnh nhân giường 4 ổn SpO2 98% theo dõi tiếp');

    expect(appendSpeechText('', 'SpO2 98%')).toBe('SpO2 98%');
    expect(appendSpeechText('SBAR:', 'SpO2 98%')).toBe('SBAR: SpO2 98%');
    expect(appendSpeechText('SBAR:\n', 'SpO2 98%')).toBe('SBAR:\nSpO2 98%');
  });

  it('commits pending interim text when recognition auto-restarts onend', () => {
    (window as any).SpeechRecognition = MockSpeechRecognition;
    render(<Harness />);

    const textarea = screen.getByLabelText('notes') as HTMLTextAreaElement;
    fireEvent.click(screen.getByRole('button'));
    const rec = MockSpeechRecognition.instances[0];

    act(() => {
      rec.onresult?.({
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'câu thứ nhất' }], {
            isFinal: false,
            length: 1
          })
        ]
      });
      rec.onend?.();
    });

    expect(rec.start).toHaveBeenCalledTimes(2);
    expect(textarea.value).toBe('câu thứ nhất');

    act(() => {
      rec.onresult?.({
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'câu thứ hai' }], {
            isFinal: true,
            length: 1
          })
        ]
      });
    });

    expect(textarea.value).toBe('câu thứ nhất câu thứ hai');
  });

  it('stops listening and reports permission error on not-allowed', () => {
    (window as any).SpeechRecognition = MockSpeechRecognition;
    render(<Harness />);

    const btn = screen.getByRole('button');
    fireEvent.click(btn);
    const rec = MockSpeechRecognition.instances[0];

    act(() => {
      rec.onerror?.({ error: 'not-allowed' });
    });

    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('stops recognition automatically when modal closes (active becomes false)', () => {
    (window as any).SpeechRecognition = MockSpeechRecognition;
    const { rerender } = render(<Harness active={true} />);

    fireEvent.click(screen.getByRole('button'));
    const rec = MockSpeechRecognition.instances[0];

    rerender(<Harness active={false} />);

    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  });
});
