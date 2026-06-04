const fs = require('fs');
const path = require('path');

// Copy node_modules to the unpacked backend folder after electron-builder runs
const source = path.join(__dirname, 'backend', 'node_modules');
const dest = path.join(__dirname, 'dist-electron', 'win-unpacked', 'resources', 'app.asar.unpacked', 'backend', 'node_modules');

console.log('[Post-Build] Copying backend/node_modules...');
console.log(`[Post-Build] Source: ${source}`);
console.log(`[Post-Build] Dest: ${dest}`);

if (!fs.existsSync(source)) {
  console.error('[Post-Build] ERROR: backend/node_modules not found!');
  process.exit(1);
}

// Create destination directory if it doesn't exist
const destDir = path.dirname(dest);
if (!fs.existsSync(destDir)) {
  fs.mkdirSync(destDir, { recursive: true });
}

// Copy function
function copyDir(src, dst) {
  if (!fs.existsSync(dst)) {
    fs.mkdirSync(dst, { recursive: true });
  }
  const files = fs.readdirSync(src);
  files.forEach(file => {
    const srcFile = path.join(src, file);
    const dstFile = path.join(dst, file);
    const stat = fs.statSync(srcFile);
    if (stat.isDirectory()) {
      copyDir(srcFile, dstFile);
    } else {
      fs.copyFileSync(srcFile, dstFile);
    }
  });
}

try {
  copyDir(source, dest);
  console.log('[Post-Build] ✓ Successfully copied node_modules');
  process.exit(0);
} catch (err) {
  console.error('[Post-Build] ERROR:', err.message);
  process.exit(1);
}
