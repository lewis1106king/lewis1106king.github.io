import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = mkdtempSync(join(tmpdir(), 'suseak-bench-'));
writeFileSync(join(output, 'package.json'), '{"type":"module"}\n');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
execFileSync(pnpm, [
  'exec', 'tsc', '--ignoreConfig',
  'src/domain/rules.ts',
  'src/algo/rng.ts', 'src/algo/geo.ts', 'src/algo/camera.ts', 'src/algo/lawnmower.ts',
  'src/algo/partition.ts', 'src/algo/coverage.ts', 'src/algo/energy.ts', 'src/algo/assign.ts',
  'src/algo/safety.ts',
  'src/sim/engine.ts', 'src/sim/metrics.ts', 'src/sim/benchmark.ts',
  '--rootDir', 'src', '--outDir', output, '--module', 'esnext', '--moduleResolution', 'bundler',
  '--target', 'ES2022', '--skipLibCheck', '--strict',
], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

function rewriteImports(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      rewriteImports(path);
      continue;
    }
    if (!entry.name.endsWith('.js')) continue;
    const source = readFileSync(path, 'utf8');
    writeFileSync(path, source.replace(/(from\s+['"])(\.\.?\/[^'"]+)(['"])/g,
      (match, prefix, specifier, quote) => /\.[cm]?js$/.test(specifier) ? match : `${prefix}${specifier}.js${quote}`));
  }
}
rewriteImports(output);

const { runBenchmark } = await import(join(output, 'sim', 'benchmark.js'));
const report = runBenchmark(20261219);
const destDir = join(root, 'public');
mkdirSync(destDir, { recursive: true });
writeFileSync(join(destDir, 'benchmark-results.json'), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(join(root, 'docs-benchmark-results.json'), `${JSON.stringify(report, null, 2)}\n`);

function pct(value) {
  return `${(value * 100).toFixed(1)}%`;
}
function num(value, digits = 1) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(digits);
}

console.log(`seed=${report.seed} seeds=${report.seeds.join(',')} command=${report.command} generatedAt=${report.generatedAt}`);
console.log(report.successRule);
console.log('primary seed rows');
console.log('drones\tpolicy\ttime_s\tcomplete\overlap\toutcome\tsuccess');
for (const row of report.rows) {
  for (const run of [row.nearest, row.weighted]) {
    console.log([
      row.droneCount,
      run.policy,
      num(run.searchTimeS, 1),
      pct(run.completion),
      pct(run.overlapRatio),
      run.outcome,
      run.success ? 'yes' : 'no',
    ].join('\t'));
  }
}
console.log('aggregates n / completion mean±std / overlap mean±std / successRate');
for (const row of report.aggregates) {
  console.log([
    row.droneCount,
    row.policy,
    row.failKind,
    row.n,
    `${pct(row.completionMean)}±${pct(row.completionStd)}`,
    `${pct(row.overlapMean)}±${pct(row.overlapStd)}`,
    pct(row.successRate),
    `timeouts=${row.timeoutCount}`,
  ].join('\t'));
}
