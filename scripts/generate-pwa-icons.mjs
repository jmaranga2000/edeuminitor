import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = resolve(projectRoot, "public/icons");
const backgroundTop = [20, 105, 154];
const backgroundBottom = [7, 59, 102];
const shield = [[0.5, 0.174], [0.75, 0.258], [0.717, 0.525], [0.5, 0.79], [0.283, 0.525], [0.25, 0.258]];
const leftPage = [[0.307, 0.315], [0.474, 0.357], [0.474, 0.604], [0.307, 0.562]];
const rightPage = [[0.526, 0.357], [0.693, 0.315], [0.693, 0.562], [0.526, 0.604]];

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const payload = Buffer.concat([name, data]);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(payload), 0);
  return Buffer.concat([header, payload, checksum]);
}

function makePng(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const cyan = [32, 191, 208];
  const lightCyan = [121, 227, 233];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const color = backgroundTop.map((value, channel) => Math.round(value + (backgroundBottom[channel] - value) * ny));
      if (insidePolygon(nx, ny, shield)) color.splice(0, 3, 255, 255, 255);
      if (insidePolygon(nx, ny, leftPage) || insidePolygon(nx, ny, rightPage)) color.splice(0, 3, 11, 79, 127);
      if (nx >= 0.486 && nx <= 0.514 && ny >= 0.35 && ny <= 0.62) color.splice(0, 3, ...cyan);
      const pageLine =
        (nx >= 0.336 && nx <= 0.447 && ny >= 0.4 && ny <= 0.425) ||
        (nx >= 0.336 && nx <= 0.447 && ny >= 0.466 && ny <= 0.491) ||
        (nx >= 0.553 && nx <= 0.664 && ny >= 0.4 && ny <= 0.425) ||
        (nx >= 0.553 && nx <= 0.664 && ny >= 0.466 && ny <= 0.491);
      if (pageLine) color.splice(0, 3, ...lightCyan);
      const offset = (y * size + x) * 4;
      pixels[offset] = color[0];
      pixels[offset + 1] = color[1];
      pixels[offset + 2] = color[2];
      pixels[offset + 3] = 255;
    }
  }

  const scanlines = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(scanlines, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(scanlines, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

await mkdir(outputDirectory, { recursive: true });
for (const size of [180, 192, 512]) {
  await writeFile(resolve(outputDirectory, `edumonitor-${size}.png`), makePng(size));
}
