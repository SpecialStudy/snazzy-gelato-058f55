// Runs the unit test suite and fails if any *critical* test file is missing,
// empty, skipped or not passing. CI must never report success when a critical
// security/regression test silently did not run (e.g. a skipped describe/it or
// a renamed/deleted test file).
//
// Usage: node scripts/verify-tests.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CRITICAL_TEST_FILES = [
  'tests/push.test.ts',
  'tests/audit-policy.test.ts',
  'tests/site-url.test.ts',
  'tests/csp.test.ts',
  'tests/storage-path.test.ts',
  'tests/report-xlsx.test.ts',
  'tests/upload-validation.test.ts',
  'tests/permissions.test.ts',
  'tests/validation.test.ts',
  'tests/domain.test.ts',
];

const root = process.cwd();
const outFile = path.join(os.tmpdir(), `androdex-vitest-${process.pid}.json`);
const vitestEntry = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');

const run = spawnSync(
  process.execPath,
  [vitestEntry, 'run', '--reporter=default', '--reporter=json', `--outputFile=${outFile}`],
  { cwd: root, stdio: 'inherit' },
);

let report;
try {
  report = JSON.parse(fs.readFileSync(outFile, 'utf8'));
} catch {
  console.error('[verify-tests] vitest did not produce a JSON report');
  process.exit(1);
} finally {
  try {
    fs.unlinkSync(outFile);
  } catch {
    // ignore cleanup failure
  }
}

const results = new Map();
for (const file of report.testResults ?? []) {
  const rel = path
    .relative(root, path.resolve(root, file.name ?? ''))
    .split(path.sep)
    .join('/');
  results.set(rel, file);
}

let failed = false;

if (run.status !== 0 || report.success !== true) {
  console.error('[verify-tests] vitest run failed');
  failed = true;
}

for (const expected of CRITICAL_TEST_FILES) {
  const file = results.get(expected);
  if (!file) {
    console.error(`[verify-tests] CRITICAL test file did not run: ${expected}`);
    failed = true;
    continue;
  }
  const assertions = file.assertionResults ?? [];
  const passed = assertions.filter((a) => a.status === 'passed').length;
  const notRun = assertions.filter(
    (a) => a.status === 'skipped' || a.status === 'pending' || a.status === 'todo',
  );
  const notPassed = assertions.filter((a) => a.status !== 'passed');
  if (passed === 0) {
    console.error(`[verify-tests] CRITICAL test file has no passing tests: ${expected}`);
    failed = true;
  }
  if (notPassed.length > 0) {
    console.error(
      `[verify-tests] CRITICAL test file has non-passing/skipped tests: ${expected} ` +
        `(${notRun.length} skipped/pending, ${notPassed.length} not passing)`,
    );
    failed = true;
  }
  if (file.status !== 'passed' || file.message) {
    console.error(`[verify-tests] CRITICAL test file status is not passed: ${expected}`);
    failed = true;
  }
}

const totals = {
  files: report.testResults?.length ?? 0,
  passed: report.numPassedTests ?? 0,
  failed: report.numFailedTests ?? 0,
  pending: report.numPendingTests ?? 0,
  todo: report.numTodoTests ?? 0,
};
console.log('[verify-tests] totals', JSON.stringify(totals));

if (failed) process.exit(1);
console.log(`[verify-tests] OK: ${CRITICAL_TEST_FILES.length} critical test files passed`);
