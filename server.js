const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const { detectImageFormat } = require("./utils/magicBytes");
const { InvalidImageError, processImage, readManifest, writeManifest } = require("./services/mediaService");

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.resolve(__dirname, "public");
const UPLOADS_DIR = path.resolve(__dirname, "uploads");
const MANIFEST_PATH = path.join(UPLOADS_DIR, "manifest.json");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});

app.use(express.static(PUBLIC_DIR));
app.use("/uploads", express.static(UPLOADS_DIR));

app.get("/api/images", async (req, res, next) => {
  try {
    res.json(await readManifest(MANIFEST_PATH));
  } catch (err) {
    next(err);
  }
});

app.post("/api/images", upload.single("image"), async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: "Image file is required" });
    }
    const format = detectImageFormat(req.file.buffer);
    if (!format) {
      return res.status(400).json({ error: "Invalid image format (JPEG, PNG, WebP only)" });
    }
    const record = await processImage(
      req.file.buffer,
      format,
      { watermarkText: req.body?.watermark, quality: req.body?.quality },
      UPLOADS_DIR
    );
    const items = await readManifest(MANIFEST_PATH);
    await writeManifest(MANIFEST_PATH, [record, ...items]);
    return res.status(201).json(record);
  } catch (err) {
    if (err instanceof InvalidImageError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    next(err);
  }
});

app.delete("/api/images/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(404).json({ error: "Not found" });
    }
    const items = await readManifest(MANIFEST_PATH);
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: "Not found" });
    }
    await Promise.allSettled([
      fs.promises.unlink(path.join(UPLOADS_DIR, id + "-thumb.webp")),
      fs.promises.unlink(path.join(UPLOADS_DIR, id + "-full.webp"))
    ]);
    items.splice(idx, 1);
    await writeManifest(MANIFEST_PATH, items);
    return res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File exceeds 5 MB limit" });
    }
    return res.status(400).json({ error: "Upload error: " + err.code });
  }
  console.error(err);
  return res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => console.log("Server running on http://localhost:" + PORT));
