// Dependency-free checks for local source imports and backend JavaScript syntax.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(target) : /\.(jsx?|css)$/.test(target) ? [target] : [];
  });
}

const files = ['client/src', 'server/src', 'server/tests'].flatMap((dir) => sourceFiles(path.join(root, dir)));
let imports = 0;
const errors = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const references = /(?:\bfrom\s*|\bimport\s*|\brequire\(\s*)(['"])((?:\.|@\/)[^'"]+)\1/g;
  for (const match of text.matchAll(references)) {
    const target = match[2].startsWith('@/')
      ? path.resolve(root, 'client/src', match[2].slice(2))
      : path.resolve(path.dirname(file), match[2]);
    const candidates = [target, `${target}.js`, `${target}.jsx`, path.join(target, 'index.js'), path.join(target, 'index.jsx')];
    if (!candidates.some((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile())) {
      errors.push(`${path.relative(root, file)}: missing ${match[2]}`);
    }
    imports++;
  }
  if (file.includes(`${path.sep}server${path.sep}`) && file.endsWith('.js')) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', windowsHide: true });
    if (result.status !== 0) errors.push(result.stderr || result.error?.message || `Syntax check failed: ${file}`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Checked ${files.length} source files and ${imports} local imports; backend syntax passed.`);
}
