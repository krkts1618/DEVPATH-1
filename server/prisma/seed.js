import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import queryCache from '../src/utils/queryCache.js';

const prisma = new PrismaClient();

const CATEGORIES = [
  { name: 'Full Stack Development', slug: 'full-stack-development', sortOrder: 1 },
  { name: 'Database Engineering', slug: 'database-engineering', sortOrder: 2 },
  {
    name: 'Computer Science Fundamentals',
    slug: 'computer-science-fundamentals',
    sortOrder: 3,
  },
  { name: 'Developer Tools', slug: 'developer-tools', sortOrder: 4 },
  { name: 'Placement Preparation', slug: 'placement-preparation', sortOrder: 5 },
  { name: 'Advanced Engineering', slug: 'advanced-engineering', sortOrder: 6 },
];

const VOCAB_WORDS = [
  {
    word: 'Ambiguous',
    partOfSpeech: 'adjective',
    teluguMeaning: 'అస్పష్టమైన / ద్వంద్వ అర్థం ఉన్న (Unclear / Double meaning)',
    englishDefinition: 'Open to more than one interpretation; not having one obvious meaning.',
    exampleSentence: 'Before coding the API, clarify any ambiguous product requirements with your lead.',
  },
  {
    word: 'Articulate',
    partOfSpeech: 'verb / adjective',
    teluguMeaning: 'స్పష్టంగా వ్యక్తపరచు (Express clearly)',
    englishDefinition: 'Having or showing the ability to speak fluently and coherently.',
    exampleSentence: 'In system design interviews, clearly articulate the trade-offs between SQL and NoSQL.',
  },
  {
    word: 'Bottleneck',
    partOfSpeech: 'noun',
    teluguMeaning: 'అడ్డంకి / వేగాన్ని తగ్గించే అంశం (Constraint slowing flow)',
    englishDefinition: 'A point of congestion in a system that slows down overall throughput.',
    exampleSentence: 'Adding a composite index eliminated the database query bottleneck on the dashboard.',
  },
  {
    word: 'Concise',
    partOfSpeech: 'adjective',
    teluguMeaning: 'సంక్షిప్తమైన మరియు స్పష్టమైన (Brief yet clear)',
    englishDefinition: 'Giving a lot of information clearly and in a few words; brief but comprehensive.',
    exampleSentence: 'Write concise pull request descriptions so reviewers understand the change in 30 seconds.',
  },
  {
    word: 'Consensus',
    partOfSpeech: 'noun',
    teluguMeaning: 'ఏకాభిప్రాయం (General agreement)',
    englishDefinition: 'General agreement among a group of people or distributed nodes.',
    exampleSentence: 'The engineering team reached consensus on using PostgreSQL for transactional workloads.',
  },
  {
    word: 'Contingency',
    partOfSpeech: 'noun',
    teluguMeaning: 'అత్యవసర ప్రత్యామ్నాయ ప్రణాళిక (Backup plan)',
    englishDefinition: 'A future event or circumstance that is possible but cannot be predicted with certainty.',
    exampleSentence: 'Keep a fallback cache as a contingency in case the upstream microservice times out.',
  },
  {
    word: 'Corroborate',
    partOfSpeech: 'verb',
    teluguMeaning: 'ధృవీకరించు / బలపరచు (Confirm with evidence)',
    englishDefinition: 'Confirm or give support to a statement, theory, or finding.',
    exampleSentence: 'Server logs corroborated the user report that token refresh failed under heavy load.',
  },
  {
    word: 'Deterministic',
    partOfSpeech: 'adjective',
    teluguMeaning: 'నిర్దిష్ట ఫలితం ఇచ్చే (Predictable outcome)',
    englishDefinition: 'Producing the exact same output whenever given the same initial state and inputs.',
    exampleSentence: 'Pure functions make unit tests deterministic and immune to flakiness.',
  },
  {
    word: 'Diligent',
    partOfSpeech: 'adjective',
    teluguMeaning: 'శ్రద్ధగా మరియు నిరంతరం కష్టపడే (Careful & persistent)',
    englishDefinition: 'Having or showing care and conscientiousness in one’s work or duties.',
    exampleSentence: 'Diligent daily practice of core patterns beats cramming 50 problems before an interview.',
  },
  {
    word: 'Discrepancy',
    partOfSpeech: 'noun',
    teluguMeaning: 'వ్యత్యాసం / తేడా (Mismatch or inconsistency)',
    englishDefinition: 'An illogical or surprising lack of compatibility or similarity between two facts.',
    exampleSentence: 'We found a discrepancy between the cached balance and the ledger totals.',
  },
  {
    word: 'Efficacy',
    partOfSpeech: 'noun',
    teluguMeaning: 'ప్రభావశీలత / పనితీరు సామర్థ్యం (Effectiveness)',
    englishDefinition: 'The ability to produce a desired or intended result.',
    exampleSentence: 'Benchmarks proved the efficacy of connection pooling for serverless Postgres.',
  },
  {
    word: 'Eloquent',
    partOfSpeech: 'adjective',
    teluguMeaning: 'ప్రభావవంతంగా మరియు స్పష్టంగా మాట్లాడే (Fluent & persuasive)',
    englishDefinition: 'Fluent or persuasive in speaking or writing.',
    exampleSentence: 'She gave an eloquent walkthrough of how the event loop schedules microtasks.',
  },
  {
    word: 'Empirical',
    partOfSpeech: 'adjective',
    teluguMeaning: 'ప్రయోగ మరియు పరిశీలన ఆధారిత (Evidence-based)',
    englishDefinition: 'Based on observation or experience rather than pure theory or guesswork.',
    exampleSentence: 'Instead of guessing, collect empirical latency metrics with a profiler.',
  },
  {
    word: 'Ephemeral',
    partOfSpeech: 'adjective',
    teluguMeaning: 'తాత్కాలికమైన / క్షణికమైన (Short-lived)',
    englishDefinition: 'Lasting for a very short time; temporary.',
    exampleSentence: 'Containers are ephemeral, so always persist state in an external database.',
  },
  {
    word: 'Granular',
    partOfSpeech: 'adjective',
    teluguMeaning: 'సూక్ష్మ స్థాయిలో ఉన్న (Fine-grained / Detailed)',
    englishDefinition: 'Characterized by a high level of detail or small, distinct components.',
    exampleSentence: 'Role-based access control lets us enforce granular permissions per endpoint.',
  },
  {
    word: 'Idempotent',
    partOfSpeech: 'adjective',
    teluguMeaning: 'పునరావృతమైనా ఫలితం మారని (Safe to retry)',
    englishDefinition: 'Producing the same effect whether applied once or multiple times.',
    exampleSentence: 'Make payment webhooks idempotent so network retries never charge a user twice.',
  },
  {
    word: 'Immutable',
    partOfSpeech: 'adjective',
    teluguMeaning: 'మార్చలేని / స్థిరమైన (Unchangeable)',
    englishDefinition: 'Unchanging over time or unable to be changed after creation.',
    exampleSentence: 'React state updates should treat arrays and objects as immutable values.',
  },
  {
    word: 'Implicit',
    partOfSpeech: 'adjective',
    teluguMeaning: 'అంతర్లీనమైన / సూచించబడిన (Implied, not directly stated)',
    englishDefinition: 'Suggested though not directly expressed.',
    exampleSentence: 'Avoid implicit type coercion in JavaScript by using strict === comparisons.',
  },
  {
    word: 'Inference',
    partOfSpeech: 'noun',
    teluguMeaning: 'అనుమానం / ఆధారాలతో నిర్ధారణ (Logical deduction)',
    englishDefinition: 'A conclusion reached on the basis of evidence and reasoning.',
    exampleSentence: 'From the heap snapshot, our inference was that unclosed listeners caused the leak.',
  },
  {
    word: 'Mitigate',
    partOfSpeech: 'verb',
    teluguMeaning: 'తీవ్రతను తగ్గించు (Reduce severity or risk)',
    englishDefinition: 'Make something less severe, harmful, or painful.',
    exampleSentence: 'Rate limiting helps mitigate brute-force login attempts on public endpoints.',
  },
  {
    word: 'Nuance',
    partOfSpeech: 'noun',
    teluguMeaning: 'సూక్ష్మమైన తేడా (Subtle distinction)',
    englishDefinition: 'A subtle difference in or shade of meaning, expression, or behavior.',
    exampleSentence: 'Understanding the nuance between concurrency and parallelism is key in OS interviews.',
  },
  {
    word: 'Pragmatic',
    partOfSpeech: 'adjective',
    teluguMeaning: 'ఆచరణాత్మకమైన (Practical & realistic)',
    englishDefinition: 'Dealing with things sensibly and realistically based on practical considerations.',
    exampleSentence: 'A pragmatic engineer ships a clean modular monolith before over-engineering microservices.',
  },
  {
    word: 'Proficient',
    partOfSpeech: 'adjective',
    teluguMeaning: 'నైపుణ్యం గల (Skilled & competent)',
    englishDefinition: 'Competent or skilled in doing or using something.',
    exampleSentence: 'Being proficient in SQL window functions simplifies complex reporting queries.',
  },
  {
    word: 'Redundant',
    partOfSpeech: 'adjective',
    teluguMeaning: 'అనవసరమైన / అదనపు (Duplicated / No longer needed)',
    englishDefinition: 'Not or no longer needed or useful; superfluous or duplicated for failover.',
    exampleSentence: 'We removed redundant API calls and added a fallback replica for high availability.',
  },
  {
    word: 'Resilient',
    partOfSpeech: 'adjective',
    teluguMeaning: 'దృఢమైన / త్వరగా కోలుకునే (Able to recover quickly)',
    englishDefinition: 'Able to withstand or recover quickly from difficult conditions or failures.',
    exampleSentence: 'Retries with exponential backoff make background workers resilient to transient blips.',
  },
  {
    word: 'Scrutinize',
    partOfSpeech: 'verb',
    teluguMeaning: 'క్షుణ్ణంగా పరిశీలించు (Examine closely)',
    englishDefinition: 'Examine or inspect closely and thoroughly.',
    exampleSentence: 'Always scrutinize edge cases like empty arrays and null inputs before submitting.',
  },
  {
    word: 'Succinct',
    partOfSpeech: 'adjective',
    teluguMeaning: 'క్లుప్తమైన మరియు స్పష్టమైన (Brief & clear)',
    englishDefinition: 'Briefly and clearly expressed.',
    exampleSentence: 'Keep your elevator pitch during HR interviews succinct and focused on impact.',
  },
  {
    word: 'Tangible',
    partOfSpeech: 'adjective',
    teluguMeaning: 'ప్రత్యక్షమైన / వాస్తవమైన (Real & measurable)',
    englishDefinition: 'Perceptible by touch; clear and definite; real.',
    exampleSentence: 'Deploying a live portfolio project gives recruiters tangible proof of your skills.',
  },
  {
    word: 'Trade-off',
    partOfSpeech: 'noun',
    teluguMeaning: 'ఒకదాని కోసం మరొకదానిని వదులుకోవడం (Balanced compromise)',
    englishDefinition: 'A balance achieved between two desirable but incompatible features.',
    exampleSentence: 'Adding more indexes speeds up reads at the trade-off of slightly slower writes.',
  },
  {
    word: 'Ubiquitous',
    partOfSpeech: 'adjective',
    teluguMeaning: 'సర్వవ్యాప్తమైన (Found everywhere)',
    englishDefinition: 'Present, appearing, or found everywhere.',
    exampleSentence: 'JSON has become ubiquitous as the standard payload format across REST APIs.',
  },
];

async function wipeStaticCurriculumData() {
  await prisma.$transaction(async (tx) => {
    await tx.revisionSession.deleteMany();
    await tx.revisionSchedule.deleteMany();
    await tx.taskReassignment.deleteMany();
    await tx.roadmapTask.deleteMany();
    await tx.roadmapDay.deleteMany();
    await tx.module.deleteMany();
    await tx.roadmapPauseHistory.deleteMany();
    await tx.roadmap.deleteMany();
  });
}

async function seedAppSettings() {
  await prisma.appSettings.upsert({
    where: { id: 'default' },
    update: {
      dailyTarget: 3,
      theme: 'dark',
      accentColor: 'forest',
    },
    create: {
      id: 'default',
      dailyTarget: 3,
      theme: 'dark',
      accentColor: 'forest',
      quietHoursStart: '22:30',
      quietHoursEnd: '06:30',
    },
  });
}

async function seedCategories() {
  for (const cat of CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, sortOrder: cat.sortOrder },
      create: cat,
    });
  }
}

async function seedVocabWords() {
  for (const item of VOCAB_WORDS) {
    await prisma.vocabWord.upsert({
      where: { word: item.word },
      update: {
        partOfSpeech: item.partOfSpeech,
        teluguMeaning: item.teluguMeaning,
        englishDefinition: item.englishDefinition,
        exampleSentence: item.exampleSentence,
      },
      create: item,
    });
  }
}

async function main() {
  const shouldWipeCurriculum = process.argv.includes('--reset');
  console.log('[Seed] Initializing settings, categories, and 30 English–Telugu vocab words...');
  queryCache.clear();

  if (shouldWipeCurriculum) {
    console.log('[Seed] --reset flag detected: clearing curriculum tables...');
    await wipeStaticCurriculumData();
  }

  await seedAppSettings();
  await seedCategories();
  await seedVocabWords();

  queryCache.clear();
  console.log(
    '[Seed] Ready: AppSettings ("default"), 6 Categories, and 30 English–Telugu VocabWords.'
  );
}

main()
  .catch((err) => {
    console.error('[Seed] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
