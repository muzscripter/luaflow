import { describe, expect, it } from 'vitest';
import { classifyChatFile, extractChatFile } from './chat-files.js';

describe('chat file extracts', () => {
  it('classifies text and binary attachments', () => {
    expect(classifyChatFile(new File(['hi'], 'notes.txt', { type: 'text/plain' }))).toBe('text');
    expect(classifyChatFile(new File(['%PDF'], 'spec.pdf', { type: 'application/pdf' }))).toBe(
      'binary',
    );
    expect(classifyChatFile(new File(['x'], 'x.exe', { type: 'application/octet-stream' }))).toBe(
      null,
    );
  });

  it('marks text extracts as untrusted data', async () => {
    const file = new File(['Coins start at 100.'], 'economy.md', { type: 'text/markdown' });
    const drafted = await extractChatFile(file);
    expect(drafted.kind).toBe('NOTES');
    expect(drafted.body).toContain('UNTRUSTED FILE EXTRACT');
    expect(drafted.body).toContain('Coins start at 100.');
  });
});
