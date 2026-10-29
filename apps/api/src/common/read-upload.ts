import { Readable } from 'node:stream';
import { AppError } from '@luaflow/contracts';

/**
 * Reads an upload body with a hard size cap. Prefer a stream from the content-type parser so
 * the route (and auth) can run before bytes are buffered; still accepts a Buffer for tests.
 */
export async function readUploadStream(body: unknown, maxBytes: number): Promise<Buffer> {
  if (Buffer.isBuffer(body)) {
    if (body.length === 0) {
      throw new AppError('validation_failed', 'Upload the file as the request body.');
    }
    if (body.length > maxBytes) {
      throw new AppError('payload_too_large', 'The upload is larger than the allowed size.');
    }
    return body;
  }
  if (!(body instanceof Readable)) {
    throw new AppError('validation_failed', 'Upload the file as the request body.');
  }

  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body) {
      const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      size += part.length;
      if (size > maxBytes) {
        throw new AppError('payload_too_large', 'The upload is larger than the allowed size.');
      }
      chunks.push(part);
    }
  } catch (error) {
    body.destroy();
    throw error;
  }
  if (size === 0) {
    throw new AppError('validation_failed', 'Upload the file as the request body.');
  }
  return Buffer.concat(chunks, size);
}
