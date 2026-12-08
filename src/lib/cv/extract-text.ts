import 'server-only';

import mammoth from 'mammoth';
import { extractText } from 'unpdf';

// Keep under Vercel's serverless request body limit (~4.5MB) with headroom.
const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4MB
const MAX_TEXT_CHARS = 40_000;

export class CVExtractionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'CVExtractionError';
    this.status = status;
  }
}

export function validateCVFile(file: File) {
  if (!file || file.size === 0) {
    throw new CVExtractionError('Please choose a CV file.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new CVExtractionError('CV file is too large. Maximum size is 4MB.');
  }

  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  const isPdf = name.endsWith('.pdf') || type === 'application/pdf';
  const isDocx =
    name.endsWith('.docx') ||
    type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (!isPdf && !isDocx) {
    throw new CVExtractionError('Only PDF and DOCX files are supported.');
  }

  return { isPdf, isDocx };
}

export async function extractCVText(file: File): Promise<string> {
  const { isPdf } = validateCVFile(file);
  const buffer = Buffer.from(await file.arrayBuffer());

  let text = '';
  if (isPdf) {
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    text = typeof result.text === 'string' ? result.text : String(result.text ?? '');
  } else {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value ?? '';
  }

  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (normalized.length < 80) {
    throw new CVExtractionError(
      'We could not extract enough text from that file. Please upload a text-based PDF/DOCX, or export your CV again.',
    );
  }

  return normalized.slice(0, MAX_TEXT_CHARS);
}
