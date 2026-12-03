
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const sharp = require("sharp");

class InvalidImageError extends Error {
  constructor(message = "Invalid or corrupted image") {
    super(message);
    this.name = "InvalidImageError";
    this.statusCode = 400;
  }
}

function escapeXml(str) {
  return String(str).replace(/[&<>'"\"]/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&apos;",
    "\"\"": "&quot;",
  }[ch]));
}

function clampQuality(rawQuality, fallback = 80) {
  const num = Number(rawQuality);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(95, Math.max(30, Math.round(num)));
}

function createWatermarkSvg(text, targetWidth, targetHeight) {
  const cleanText = String(text || "").trim().slice(0, 30);
  if (!cleanText || targetWidth < 20 || targetHeight < 20) return null;

  const svgWidth = Math.min(400, Math.max(20, targetWidth - 16));
  const svgHeight = Math.min(48, Math.max(20, targetHeight - 16));
  const fontSize = Math.max(11, Math.min(18, Math.floor(svgHeight * 0.38)));
  const safeText = escapeXml(cleanText);

  const svg = `<svg width="${svgWidth}" height="${svgHeight}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${svgWidth}" height="${svgHeight}" rx="6" fill="rgba(0,0,0,0.5)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="${fontSize}" fill="rgba(255,255,255,0.92)">${safeText}</text></svg>`;
  return Buffer.from(svg);
}

async function processImage(buffer, format, options = {}, uploadsDir) {
  const id = crypto.randomUUID();
  const quality = clampQuality(options.quality, 80);
  const watermarkText = typeof options.watermarkText === "string"
    ? options.watermarkText.trim().slice(0, 30)
    : "";

  let meta;
  try {
    meta = await sharp(buffer).rotate().metadata();
    if (!meta.width || !meta.height) {
      throw new InvalidImageError("Cannot read image dimensions");
    }
  } catch (err) {
    if (err instanceof InvalidImageError) throw err;
    throw new InvalidImageError("Corrupted or invalid image file");
  }

  const thumbPath = path.join(uploadsDir, `${id}-thumb.webp`);
  const fullPath = path.join(uploadsDir, `${id}-full.webp`);

  try {
    await sharp(buffer)
      .rotate()
      .resize(300, 300, { fit: "cover" })
      .webp({ quality: 75 })
      .toFile(thumbPath);

    let fullPipeline = sharp(buffer)
      .rotate()
      .resize({ width: 1200, withoutEnlargement: true });

    const resizedInfo = await fullPipeline.clone().toBuffer({ resolveWithObject: true });
    const svgBuffer = createWatermarkSvg(watermarkText, resizedInfo.info.width, resizedInfo.info.height);

    if (svgBuffer) {
      fullPipeline = fullPipeline.composite([{ input: svgBuffer, gravity: "southeast" }]);
    }

    const fullInfo = await fullPipeline.webp({ quality }).toFile(fullPath);

    const originalSize = buffer.length;
    const outputSize = fullInfo.size;
    const compressionPercent = originalSize > 0
      ? Number((((originalSize - outputSize) / originalSize) * 100).toFixed(1))
      : 0;

    return {
      id,
      originalFormat: format,
      originalSize,
      outputSize,
      compressionPercent,
      width: fullInfo.width,
      height: fullInfo.height,
      quality,
      watermarkText: svgBuffer ? watermarkText : "",
      thumbUrl: `/uploads/${id}-thumb.webp`,
      fullUrl: `/uploads/${id}-full.webp`,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    await Promise.allSettled([
      fs.promises.unlink(thumbPath),
      fs.promises.unlink(fullPath),
    ]);
    if (err instanceof InvalidImageError) throw err;
    throw new InvalidImageError("Sharp processing failed");
  }
}

async function readManifest(manifestPath) {
  try {
    const content = await fs.promises.readFile(manifestPath, "utf8");
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

async function writeManifest(manifestPath, items) {
  await fs.promises.writeFile(manifestPath, JSON.stringify(items, null, 2), "utf8");
}

module.exports = {
  InvalidImageError,
  processImage,
  readManifest,
  writeManifest,
};
