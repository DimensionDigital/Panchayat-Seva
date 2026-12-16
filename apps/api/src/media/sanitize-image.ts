import { crc32, deflateSync } from "node:zlib";

const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS"]);

export type SniffedImage = "image/jpeg" | "image/png" | "image/webp";

export function sniffImage(buffer: Buffer): SniffedImage | null {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer.length > 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}

/** Removes metadata containers. This does not detect photographed identity documents. */
export function sanitizeImage(buffer: Buffer): { mime: SniffedImage; data: Buffer } | null {
  const mime = sniffImage(buffer);
  if (!mime) return null;
  if (mime === "image/jpeg") {
    const data = stripJpeg(buffer);
    return data ? { mime, data } : null;
  }
  if (mime === "image/png") {
    const data = stripPng(buffer);
    return data ? { mime, data } : null;
  }
  const data = stripWebp(buffer);
  return data ? { mime, data } : null;
}

export function samplePng(): Buffer {
  const width = 48;
  const height = 32;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const index = row + 1 + x * 3;
      raw[index] = 15;
      raw[index + 1] = 70;
      raw[index + 2] = 120;
    }
  }
  return pngFromChunks([
    chunk("IHDR", ihdr(width, height)),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function stripJpeg(buffer: Buffer): Buffer | null {
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset];
    offset += 1;
    if (marker === 0xd9) {
      parts.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0xda) {
      const start = offset - 2;
      const end = buffer.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (end < start) return null;
      parts.push(buffer.subarray(start, end + 2));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(Buffer.from([0xff, marker]));
      continue;
    }
    if (offset + 2 > buffer.length) return null;
    const size = buffer.readUInt16BE(offset);
    if (size < 2 || offset + size > buffer.length) return null;
    const isMetadata = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) parts.push(buffer.subarray(offset - 2, offset + size));
    offset += size;
  }
  return Buffer.concat(parts);
}

function stripPng(buffer: Buffer): Buffer | null {
  const signature = buffer.subarray(0, 8);
  const kept: Buffer[] = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const end = offset + 12 + length;
    if (end > buffer.length) return null;
    if (PNG_KEEP.has(type)) kept.push(buffer.subarray(offset, end));
    offset = end;
    if (type === "IEND") break;
  }
  if (!kept.some((chunk) => chunk.subarray(4, 8).toString("ascii") === "IHDR")) return null;
  if (!kept.some((chunk) => chunk.subarray(4, 8).toString("ascii") === "IDAT")) return null;
  return Buffer.concat([signature, ...kept]);
}

function stripWebp(buffer: Buffer): Buffer | null {
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunks: Buffer[] = [];
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const type = buffer.subarray(offset, offset + 4).toString("ascii");
    const size = buffer.readUInt32LE(offset + 4);
    const padded = size + (size % 2);
    const end = offset + 8 + padded;
    if (end > buffer.length) return null;
    if (type !== "EXIF" && type !== "XMP " && type !== "ICCP") chunks.push(buffer.subarray(offset, end));
    offset = end;
  }
  const body = Buffer.concat(chunks);
  const out = Buffer.alloc(12 + body.length);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(4 + body.length, 4);
  out.write("WEBP", 8, "ascii");
  body.copy(out, 12);
  return out;
}

function ihdr(width: number, height: number): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = 8;
  data[9] = 2;
  return data;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type), data]));
  out.writeUInt32BE(crc >>> 0, 8 + data.length);
  return out;
}

function pngFromChunks(chunks: Buffer[]): Buffer {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);
}
