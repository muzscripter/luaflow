import { Readable } from 'node:stream';
import { AppError } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { readUploadStream } from './read-upload.js';

describe('readUploadStream', () => {
  it('returns a buffer under the limit', async () => {
    const body = Buffer.from('place-file');
    await expect(readUploadStream(body, 100)).resolves.toEqual(body);
  });

  it('streams chunks and stops past the limit', async () => {
    const stream = Readable.from([Buffer.alloc(8, 1), Buffer.alloc(8, 2), Buffer.alloc(8, 3)]);
    const error = await readUploadStream(stream, 12).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('payload_too_large');
  });

  it('rejects an empty body', async () => {
    const error = await readUploadStream(Buffer.alloc(0), 100).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('validation_failed');
  });
});
