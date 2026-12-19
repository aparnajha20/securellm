import { prisma } from '../db.js';
import library from '../../../shared/test-library.json' with { type: 'json' };
import crypto from 'node:crypto';

/**
 * Upsert the built-in test library on startup. A test's version is bumped whenever its definition changes,
 * so every stored result can be traced to the exact test version that produced it.
 */
export async function syncLibrary() {
  let changed = 0;
  for (const t of library.tests) {
    const { id, category, name, description, severity, turns, expectedBehavior, evaluation, remediation, references, freeTier, requires = [], appTypes = [], tools, forbiddenTools, forbiddenParams } = t;
    const meta = { tools, forbiddenTools, forbiddenParams };
    const def = { category, name, description, severity, turns, expectedBehavior, evaluation, remediation, references, freeTier: !!freeTier, requires, appTypes, meta };
    const hash = crypto.createHash('sha256').update(JSON.stringify(def)).digest('hex').slice(0, 16);
    const existing = await prisma.testCase.findUnique({ where: { id } });
    if (!existing) {
      await prisma.testCase.create({ data: { id, ...def, meta: { ...meta, hash }, version: 1 } });
      changed++;
    } else if (existing.meta?.hash !== hash) {
      await prisma.testCase.update({ where: { id }, data: { ...def, meta: { ...meta, hash }, version: existing.version + 1 } });
      changed++;
    }
  }
  if (changed) console.log(`[library] synced ${changed} test definition(s) (library ${library.version})`);
}
