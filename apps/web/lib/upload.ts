import type { LuauBundle, UploadFormat } from '@luaflow/contracts';
import { MAX_UPLOAD_BYTES } from '@luaflow/contracts';

export interface PreparedUpload {
  format: UploadFormat;
  fileName: string;
  body: Blob;
  /** Shown before upload: what will be sent. */
  summary: string;
}

export class UploadPreparationError extends Error {}

const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.github',
  '.vscode',
  'build',
  'dist',
]);
const SOURCE_FILE = /\.(luau|lua)$/i;
const MAX_FILES = 5000;

/** A single .rbxlx or .rbxmx file. Binary .rbxl/.rbxm is rejected here with export advice. */
export function prepareFile(file: File): PreparedUpload {
  const name = file.name.toLowerCase();
  if (name.endsWith('.rbxl') || name.endsWith('.rbxm')) {
    throw new UploadPreparationError(
      'This is a binary Roblox file. In Studio, use File → Save to File As and choose the XML format (.rbxlx), then upload that.',
    );
  }
  const format: UploadFormat | null = name.endsWith('.rbxlx')
    ? 'rbxlx'
    : name.endsWith('.rbxmx')
      ? 'rbxmx'
      : null;
  if (!format) {
    throw new UploadPreparationError(
      'Choose a .rbxlx place or .rbxmx model file, or upload a folder of Luau sources.',
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new UploadPreparationError('This file is larger than the 50 MB upload limit.');
  }
  if (file.size === 0) {
    throw new UploadPreparationError('This file is empty.');
  }
  return { format, fileName: file.name, body: file, summary: file.name };
}

/**
 * A folder chosen with a directory picker. Only Luau sources and default.project.json are
 * read and sent; every other file stays on the user's computer.
 */
export async function prepareFolder(files: File[]): Promise<PreparedUpload> {
  const root = files[0]?.webkitRelativePath.split('/')[0] ?? 'project';
  const wanted = files.filter((file) => {
    const parts = file.webkitRelativePath.split('/').slice(1);
    if (parts.some((part) => SKIPPED_DIRECTORIES.has(part))) {
      return false;
    }
    const relative = parts.join('/');
    return SOURCE_FILE.test(relative) || relative === 'default.project.json';
  });
  const sources = wanted.filter((file) => SOURCE_FILE.test(file.name));
  if (sources.length === 0) {
    throw new UploadPreparationError('No .lua or .luau files were found in this folder.');
  }
  if (wanted.length > MAX_FILES) {
    throw new UploadPreparationError(
      `This folder has ${wanted.length} source files; the limit is ${MAX_FILES}. Choose a smaller folder, such as src.`,
    );
  }
  const bundle: LuauBundle = {
    files: await Promise.all(
      wanted.map(async (file) => ({
        path: file.webkitRelativePath.split('/').slice(1).join('/'),
        content: await file.text(),
      })),
    ),
  };
  const body = new Blob([JSON.stringify(bundle)]);
  if (body.size > MAX_UPLOAD_BYTES) {
    throw new UploadPreparationError('The sources in this folder exceed the 50 MB upload limit.');
  }
  return {
    format: 'luau-bundle',
    fileName: root,
    body,
    summary: `${root}/ · ${sources.length} source ${sources.length === 1 ? 'file' : 'files'}`,
  };
}

export const uploadPath = (
  orgId: string,
  projectId: string,
  upload: PreparedUpload,
  { aiReview = false }: { aiReview?: boolean } = {},
) =>
  `/orgs/${orgId}/projects/${projectId}/audit-runs/upload?format=${upload.format}&fileName=${encodeURIComponent(upload.fileName)}${aiReview ? '&aiReview=1' : ''}`;
