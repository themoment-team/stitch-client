import { deflateSync } from "node:zlib";
import type { Drawing } from "@/types";

/**
 * 서버에서 픽셀 그림을 PNG로 만듦 (브라우저의 drawingToPngDataUrl과 같은 역할)
 * 클라이언트가 보낸 이미지를 그대로 채점하면 제출한 그림과 다른 이미지를 보낼 수 있으므로,
 * 서버가 저장한 칸 데이터로 직접 이미지를 만들어 AI에 보냄
 */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** 색 형식: 알파 없는 RGB (빈 칸은 배경색으로 채우므로 투명이 필요 없음) */
const COLOR_TYPE_RGB = 2;
const BYTES_PER_PIXEL = 3;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (buffer: Buffer) => {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const createChunk = (type: string, data: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
};

const hexToRgb = (hex: string): [number, number, number] => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
};

/** 한 칸을 cellSize px 정사각형으로 키운 PNG. 빈 칸은 background 색으로 칠함 */
export const drawingToPng = ({ size, pixels }: Drawing, cellSize: number, background = "#ffffff"): Buffer => {
  const width = size * cellSize;
  const rowBytes = width * BYTES_PER_PIXEL + 1;
  const raw = Buffer.alloc(rowBytes * width);
  const backgroundRgb = hexToRgb(background);
  const colors = pixels.map((pixel) => (pixel ? hexToRgb(pixel) : backgroundRgb));

  for (let y = 0; y < width; y++) {
    // 각 줄의 첫 바이트는 필터 종류. 0(없음)으로 두고 색만 채움
    const rowStart = y * rowBytes + 1;
    const cellRow = Math.floor(y / cellSize) * size;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = colors[cellRow + Math.floor(x / cellSize)];
      const offset = rowStart + x * BYTES_PER_PIXEL;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(width, 4);
  header[8] = 8; // 채널당 비트 수
  header[9] = COLOR_TYPE_RGB;
  // 10~12: 압축·필터·인터레이스 방식은 모두 기본값(0)

  return Buffer.concat([
    PNG_SIGNATURE,
    createChunk("IHDR", header),
    createChunk("IDAT", deflateSync(raw)),
    createChunk("IEND", Buffer.alloc(0)),
  ]);
};
