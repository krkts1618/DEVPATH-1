import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import potdService from '../src/services/potd.service.js';
import { getISTDateString } from '../src/utils/istDate.util.js';
import queryCache from '../src/utils/queryCache.js';

const prisma = new PrismaClient();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const filePath = path.join(__dirname, 'dsa-problems-310.json');
  const raw = await fs.readFile(filePath, 'utf8');
  const problems = JSON.parse(raw);

  console.log(`[DSA Import] Loading ${problems.length} curated problems...`);

  const existing = await prisma.dsaProblem.findMany({
    select: { title: true, platform: true },
  });
  const existingKeys = new Set(
    existing.map((e) => `${e.title.toLowerCase()}::${e.platform.toLowerCase()}`)
  );

  const toInsert = [];
  for (const item of problems) {
    const key = `${item.title.toLowerCase()}::${item.platform.toLowerCase()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    toInsert.push({
      title: item.title,
      platform: item.platform,
      problemUrl: item.problemUrl || null,
      difficulty: item.difficulty,
      pattern: item.pattern,
      status: 'unsolved',
      language: 'Java',
      masteryLevel: 0,
      solveCount: 0,
      needsResolve: false,
      approachNotes: item.approachNotes || null,
    });
  }

  if (toInsert.length > 0) {
    await prisma.dsaProblem.createMany({ data: toInsert });
  }

  const istDate = getISTDateString();
  const todayPotd = await potdService.getOrAssignTodayPotd(istDate);

  queryCache.clear();
  console.log(
    `[DSA Import] Inserted ${toInsert.length} new problems (skipped ${problems.length - toInsert.length} duplicates). Today's POTD: ${todayPotd?.problem?.title || 'None'}.`
  );
}

main()
  .catch((err) => {
    console.error('[DSA Import] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
