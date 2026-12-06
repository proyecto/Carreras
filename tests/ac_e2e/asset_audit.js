"use strict";

const fs = require("fs");
const path = require("path");

const MAX_GH_BYTES = 100 * 1024 * 1024;

function scanDirSizes(root, dirPath, files = []) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      scanDirSizes(root, fullPath, files);
    } else if (entry.isFile()) {
      files.push({
        rel: path.relative(root, fullPath),
        size: fs.statSync(fullPath).size,
      });
    }
  }
  return files;
}

function runAssetSizeAudit(root, assert) {
  const files = [
    ...scanDirSizes(root, path.join(root, "models/tracks")),
    ...scanDirSizes(root, path.join(root, "models/cars")),
  ];
  const oversized = files.filter((file) => file.size >= MAX_GH_BYTES);
  const emptyFiles = files.filter((file) => file.size === 0);

  assert(
    oversized.length === 0,
    `0 archivos >= 100 MB en tracks/ y cars/ (${files.length} archivos auditados)`,
  );
  assert(emptyFiles.length === 0, "0 archivos vacíos en tracks/ y cars/");
}

module.exports = { runAssetSizeAudit };
