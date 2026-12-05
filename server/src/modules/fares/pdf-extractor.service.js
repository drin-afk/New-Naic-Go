const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { ApiError } = require('../../shared/utils/http');

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validate that a buffer is a genuine PDF document using magic bytes (%PDF-).
 */
function assertPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) {
    throw ApiError.badRequest('Upload a valid PDF file.');
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw ApiError.badRequest('PDF file exceeds the 10 MB upload limit.');
  }
  const header = buffer.subarray(0, 8).toString('latin1');
  if (!header.startsWith('%PDF-')) {
    throw ApiError.badRequest('Uploaded file is not a valid PDF document (magic bytes mismatch).');
  }
}

/**
 * Decode PDF literal string escapes: \n, \r, \t, \(, \), \\, and octal \ddd.
 */
function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next >= '0' && next <= '7') {
      let oct = next;
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

/**
 * Decode a PDF hex string <...> into UTF-8 / UTF-16BE / Latin1 readable text.
 */
function decodePdfHexString(hex) {
  const clean = hex.replace(/\s+/g, '');
  if (!clean.length) return '';
  const padded = clean.length % 2 === 1 ? clean + '0' : clean;
  const buf = Buffer.from(padded, 'hex');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    // UTF-16BE
    let str = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      str += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return str;
  }
  return buf.toString('latin1');
}

/**
 * Extract text operators (Tj, TJ, ', ") from a decompressed PDF content stream.
 */
function extractTextFromPdfContentStream(content) {
  const chunks = [];
  // Match BT ... ET text blocks or scan entire stream if BT/ET are split
  const blockRegex = /BT([\s\S]*?)ET/g;
  let match;
  const blocks = [];
  while ((match = blockRegex.exec(content)) !== null) {
    blocks.push(match[1]);
  }
  const targets = blocks.length ? blocks : [content];

  for (const block of targets) {
    const lineParts = [];
    // Match:
    // 1. Array of strings/kerning: [(...) -20 (...) <HEX>] TJ
    // 2. Literal string show: (...) Tj or (...) ' or (...) "
    // 3. Hex string show: <...> Tj
    // 4. Newline operators: T*, Td, TD
    const tokenRegex = /\[((?:[^[\]]|\((?:[^()\\]|\\.)*\))*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*Tj|(T\*|\bTd\b|\bTD\b)/g;
    let tok;
    while ((tok = tokenRegex.exec(block)) !== null) {
      if (tok[1] !== undefined) {
        const inner = tok[1];
        const innerRegex = /\(((?:[^()\\]|\\.)*)\)|<([0-9A-Fa-f\s]+)>/g;
        let sub;
        let word = '';
        while ((sub = innerRegex.exec(inner)) !== null) {
          if (sub[1] !== undefined) word += decodePdfLiteralString(sub[1]);
          else if (sub[2] !== undefined) word += decodePdfHexString(sub[2]);
        }
        if (word) lineParts.push(word);
      } else if (tok[2] !== undefined) {
        lineParts.push(decodePdfLiteralString(tok[2]));
      } else if (tok[3] !== undefined) {
        lineParts.push(decodePdfHexString(tok[3]));
      } else if (tok[4] !== undefined) {
        lineParts.push('\n');
      }
    }
    const joined = lineParts.join(' ').replace(/[ \t]+\n[ \t]*/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
    if (joined) chunks.push(joined);
  }
  return chunks.join('\n');
}

/**
 * Extract readable text from a PDF buffer by decompressing FlateDecode streams
 * and parsing PDF text operators.
 */
function extractTextFromPdfBuffer(buffer) {
  const raw = buffer.toString('latin1');
  const extractedStreams = [];
  let imageStreamCount = 0;

  // Count image XObjects to detect scanned PDFs
  const imageMatches = raw.match(/\/Subtype\s*\/Image\b/g);
  if (imageMatches) imageStreamCount = imageMatches.length;

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = streamRegex.exec(raw)) !== null) {
    const startIdx = m.index;
    const dictSlice = raw.slice(Math.max(0, startIdx - 350), startIdx);
    const streamBytes = Buffer.from(m[1], 'latin1');
    let decoded = null;

    if (/\/Filter\s*(?:\[\s*)?\/FlateDecode\b/.test(dictSlice)) {
      try {
        decoded = zlib.inflateSync(streamBytes).toString('latin1');
      } catch {
        try {
          decoded = zlib.inflateRawSync(streamBytes).toString('latin1');
        } catch {
          decoded = null;
        }
      }
    } else if (!/\/Subtype\s*\/Image\b/.test(dictSlice) && !/\/Filter\s*\/DCTDecode\b/.test(dictSlice)) {
      decoded = streamBytes.toString('latin1');
    }

    if (decoded) {
      const text = extractTextFromPdfContentStream(decoded);
      if (text && /[A-Za-z0-9]/.test(text)) {
        extractedStreams.push(text);
      }
    }
  }

  // Fallback: also scan uncompressed literal strings in the PDF if stream extraction found nothing
  if (!extractedStreams.length) {
    const fallbackText = extractTextFromPdfContentStream(raw);
    if (fallbackText && /[A-Za-z0-9]/.test(fallbackText)) {
      extractedStreams.push(fallbackText);
    }
  }

  const fullText = extractedStreams
    .join('\n')
    // eslint-disable-next-line no-control-regex -- Deliberately strip PDF control bytes from extracted text.
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text: fullText, imageStreamCount };
}

/**
 * Attempt OCR on embedded JPEG images or via local Tesseract CLI when a PDF is scanned.
 */
function attemptOcrOnScannedPdf(buffer, storedFilePath) {
  const tesseractBin = process.env.TESSERACT_PATH || 'tesseract';
  const check = spawnSync(tesseractBin, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
  const tesseractAvailable = check.status === 0;

  // Extract embedded JPEG streams (FFD8 ... FFD9) from the PDF buffer
  const jpegs = [];
  let offset = 0;
  while (offset < buffer.length - 4 && jpegs.length < 5) {
    const soi = buffer.indexOf(Buffer.from([0xff, 0xd8, 0xff]), offset);
    if (soi === -1) break;
    const eoi = buffer.indexOf(Buffer.from([0xff, 0xd9]), soi + 3);
    if (eoi === -1) break;
    const jpg = buffer.subarray(soi, eoi + 2);
    if (jpg.length > 512) jpegs.push(jpg);
    offset = eoi + 2;
  }

  if (tesseractAvailable && jpegs.length > 0 && storedFilePath) {
    const ocrTexts = [];
    for (let i = 0; i < jpegs.length; i++) {
      const tmpImg = `${storedFilePath}.page_${i + 1}.jpg`;
      try {
        fs.writeFileSync(tmpImg, jpegs[i]);
        const res = spawnSync(tesseractBin, [tmpImg, 'stdout', '-l', 'eng'], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 25000,
        });
        if (res.status === 0 && res.stdout && res.stdout.trim()) {
          ocrTexts.push(res.stdout.trim());
        }
      } finally {
        try { fs.unlinkSync(tmpImg); } catch {}
      }
    }
    if (ocrTexts.length) {
      return {
        ocrText: ocrTexts.join('\n\n'),
        method: 'ocr_tesseract',
        ocrAvailable: true,
        embeddedImages: jpegs.length,
      };
    }
  }

  return {
    ocrText: '',
    method: tesseractAvailable ? 'ocr_no_readable_images' : 'manual_transcription_required',
    ocrAvailable: tesseractAvailable,
    embeddedImages: jpegs.length,
  };
}

/**
 * Parse extracted text for candidate fare matrix parameters and table rows.
 * Never marks any candidate as verified — all values are returned as draft candidates for administrator review.
 */
function parseFareCandidatesFromText(text) {
  const clean = String(text || '').trim();
  if (!clean) {
    return {
      vehicle_class: null,
      fare_type: 'distance',
      base_fare: null,
      base_distance_km: null,
      additional_rate: null,
      fixed_fare: null,
      rounding_increment: '0.25',
      effective_from: null,
      discount_percent: null,
      table_rows: [],
    };
  }

  const lower = clean.toLowerCase();
  let vehicle_class = 'traditional_jeepney';
  if (lower.includes('tricycle') || lower.includes('toda') || lower.includes('ordinance')) {
    vehicle_class = 'naic_tricycle';
  } else if (lower.includes('modern') && (lower.includes('jeep') || lower.includes('puj'))) {
    vehicle_class = 'modern_jeepney';
  } else if (lower.includes('provincial') && lower.includes('air')) {
    vehicle_class = 'provincial_bus_regular_aircon';
  } else if (lower.includes('provincial') && lower.includes('bus')) {
    vehicle_class = 'provincial_bus_ordinary';
  } else if (lower.includes('city') && lower.includes('air')) {
    vehicle_class = 'city_bus_air_conditioned';
  } else if (lower.includes('bus')) {
    vehicle_class = 'city_bus_ordinary';
  }

  // Detect base / minimum fare: e.g. "base fare of PHP 13.00", "minimum fare: ₱14.00", "First 4 km: 13.00"
  const baseMatch =
    clean.match(/(?:base|minimum|regular|first\s+\d+\s*(?:km|kilomet(?:er|re)s?))[^0-9₱P]{0,35}(?:PHP|₱|P|Php)?\s*(\d{1,4}(?:\.\d{1,2})?)/i)
    || clean.match(/(?:PHP|₱)\s*(\d{1,4}(?:\.\d{1,2})?)/i);
  const base_fare = baseMatch ? Number(baseMatch[1]).toFixed(2) : null;

  // Detect base distance in km: e.g. "first 4 kilometers", "first 4 km", "base distance 5 km"
  const distMatch = clean.match(/(?:first|initial|base\s+distance(?:\s+of)?)\s+(\d{1,2}(?:\.\d{1,3})?)\s*(?:km|kilomet(?:er|re)s?)/i);
  const base_distance_km = distMatch ? Number(distMatch[1]).toFixed(3) : null;

  // Detect additional rate per km: e.g. "additional PHP 1.80 per km", "succeeding km: 2.20", "per kilometer: 1.80"
  const addMatch =
    clean.match(/(?:additional|succeeding|per\s+succeeding|every\s+succeeding)[^0-9₱P]{0,40}(?:PHP|₱|P|Php)?\s*(\d{1,3}\.\d{1,4})/i)
    || clean.match(/(?:PHP|₱)\s*(\d{1,2}\.\d{2,4})\s*(?:per|\/)\s*(?:km|kilomet(?:er|re))/i);
  const additional_rate = addMatch ? addMatch[1] : null;

  // Detect discount percentage: e.g. "20% discount"
  const discMatch = clean.match(/(\d{1,2})\s*%\s*(?:discount|student|senior|pwd)/i);
  const discount_percent = discMatch ? discMatch[1] : '20';

  // Detect effective date (YYYY-MM-DD or Month DD, YYYY)
  let effective_from = null;
  const isoDate = clean.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoDate) {
    effective_from = isoDate[1];
  } else {
    const namedDate = clean.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(20\d{2})\b/i);
    if (namedDate) {
      const parsed = new Date(`${namedDate[1]} ${namedDate[2]}, ${namedDate[3]} UTC`);
      if (!Number.isNaN(parsed.getTime())) {
        effective_from = parsed.toISOString().slice(0, 10);
      }
    }
  }

  // Extract structured table rows like "1 km   13.00   10.40" or "Naic - Trece   35.00"
  const table_rows = [];
  for (const rawLine of clean.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Distance row: <km> <regular_fare> [discounted_fare]
    const kmRow = line.match(/^(\d{1,3}(?:\.\d{1,2})?)\s*(?:km)?\s+(?:PHP|₱|P)?\s*(\d{1,4}\.\d{2})(?:\s+(?:PHP|₱|P)?\s*(\d{1,4}\.\d{2}))?$/i);
    if (kmRow) {
      table_rows.push({
        kind: 'distance_row',
        distance_km: Number(kmRow[1]),
        regular_fare: kmRow[2],
        discounted_fare: kmRow[3] || null,
      });
      continue;
    }
    // Stop / route pair row: <label> ... <fare> (excluding descriptive prose lines like "base fare PHP 13.00")
    const destRow = line.match(/^([A-Za-z][A-Za-z0-9\s–—\->/(),.]{2,65}?)\s+(?:PHP|₱|P)\s*(\d{1,4}(?:\.\d{2})?)$/);
    if (destRow && !/\b(?:base\s+fare|minimum\s+fare|additional|succeeding|per\s+km|discount)\b/i.test(destRow[1])) {
      table_rows.push({
        kind: 'destination_row',
        label: destRow[1].trim(),
        regular_fare: Number(destRow[2]).toFixed(2),
      });
    }
  }

  // If no base_fare was matched by keywords but we have distance table rows, use row 1
  const inferredBaseFare = base_fare || (table_rows[0]?.regular_fare ?? null);

  return {
    vehicle_class,
    fare_type: additional_rate || base_distance_km || table_rows.some((r) => r.kind === 'distance_row') ? 'distance' : (inferredBaseFare ? 'fixed' : 'distance'),
    base_fare: inferredBaseFare,
    base_distance_km,
    additional_rate,
    fixed_fare: !additional_rate && inferredBaseFare ? inferredBaseFare : null,
    rounding_increment: '0.25',
    effective_from,
    discount_percent,
    table_rows: table_rows.slice(0, 50),
  };
}

/**
 * Full pipeline to validate, archive, extract text / run OCR, and parse candidate fare rules from an uploaded PDF.
 */
async function processUploadedPdf(buffer, originalName = 'document.pdf', storageDir) {
  assertPdfBuffer(buffer);
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeName = `${hash}.pdf`;
  let storedPath = null;
  if (storageDir) {
    fs.mkdirSync(storageDir, { recursive: true });
    storedPath = path.join(storageDir, safeName);
    fs.writeFileSync(storedPath, buffer);
  }

  const { text, imageStreamCount } = extractTextFromPdfBuffer(buffer);
  let finalText = text;
  let extractionMethod = 'pdf_text_stream';
  let ocrStatus = { ocrAvailable: false, embeddedImages: imageStreamCount };

  if (finalText.length < 20) {
    const ocr = attemptOcrOnScannedPdf(buffer, storedPath);
    ocrStatus = { ocrAvailable: ocr.ocrAvailable, embeddedImages: ocr.embeddedImages };
    if (ocr.ocrText && ocr.ocrText.length >= 10) {
      finalText = ocr.ocrText;
      extractionMethod = ocr.method;
    } else {
      extractionMethod = ocr.method;
    }
  }

  const candidates = parseFareCandidatesFromText(finalText);
  return {
    original_name: String(originalName || 'document.pdf').slice(0, 255),
    content_hash: hash,
    stored_file_name: safeName,
    size_bytes: buffer.length,
    extraction_method: extractionMethod,
    ocr_available: ocrStatus.ocrAvailable,
    embedded_images: ocrStatus.embeddedImages,
    extracted_text: finalText.slice(0, 15000),
    requires_manual_transcription: finalText.length < 20,
    candidates,
  };
}

module.exports = {
  assertPdfBuffer,
  extractTextFromPdfBuffer,
  parseFareCandidatesFromText,
  processUploadedPdf,
};
