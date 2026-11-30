#!/usr/bin/env node
// Validates content/questions.json. Exits non-zero (failing the build) if:
// - duplicate question id, duplicate question text, overlap between mocks,
// - any mock has != 24 questions, any mock is missing a chapter,
// - any mock repeats a topic (max 1 question per topic per mock).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bank = JSON.parse(readFileSync(join(root, 'content', 'questions.json'), 'utf8'));

const errors = [];
if (!Array.isArray(bank)) errors.push('questions.json must be a JSON array');
const seenIds = new Map();
const seenText = new Map();
const byMock = new Map();
for (const q of bank) {
  if (!q.id || !q.question || !Array.isArray(q.options) || !Array.isArray(q.correct) || !q.explanation || !q.handbookRef) {
    errors.push(`Question ${q.id ?? '(no id)'} is missing a required field (id/question/options/correct/explanation/handbookRef)`);
  }
  if (seenIds.has(q.id)) errors.push(`Duplicate id: ${q.id}`);
  seenIds.set(q.id, true);
  const text = String(q.question).trim().toLowerCase();
  if (seenText.has(text)) errors.push(`Duplicate question text: "${q.question}" (ids ${seenText.get(text)} and ${q.id})`);
  seenText.set(text, q.id);
  if (!['single', 'true_false', 'choose_two', 'choose_statement'].includes(q.type)) errors.push(`Question ${q.id} has invalid type ${q.type}`);
  const expectedOptions = q.type === 'single' || q.type === 'choose_two' ? 4 : 2;
  if (q.options.length !== expectedOptions) errors.push(`Question ${q.id} (${q.type}) must have ${expectedOptions} options, has ${q.options.length}`);
  if (q.type === 'choose_two' && q.correct.length !== 2) errors.push(`Question ${q.id} (choose_two) must have exactly 2 correct answers`);
  if (q.type !== 'choose_two' && q.correct.length !== 1) errors.push(`Question ${q.id} (${q.type}) must have exactly 1 correct answer`);
  if (q.correct.some((i) => i < 0 || i >= q.options.length)) errors.push(`Question ${q.id} has a correct index outside its options`);
  if (q.chapter < 1 || q.chapter > 5) errors.push(`Question ${q.id} has invalid chapter ${q.chapter}`);
  if (!byMock.has(q.mock)) byMock.set(q.mock, []);
  byMock.get(q.mock).push(q);
}
for (const [mock, qs] of [...byMock.entries()].sort((a, b) => a[0] - b[0])) {
  if (qs.length !== 24) errors.push(`Mock ${mock} has ${qs.length} questions, expected 24`);
  const chapters = new Set(qs.map((q) => q.chapter));
  for (let c = 1; c <= 5; c++) if (!chapters.has(c)) errors.push(`Mock ${mock} is missing chapter ${c}`);
  const topics = new Map();
  for (const q of qs) {
    if (topics.has(q.topic)) errors.push(`Mock ${mock} repeats topic "${q.topic}" (ids ${topics.get(q.topic)} and ${q.id})`);
    topics.set(q.topic, q.id);
  }
}
if (bank.length !== 120) errors.push(`Bank has ${bank.length} questions, expected 120 (5 mocks x 24)`);
if (errors.length) {
  console.error(`Question bank validation FAILED (${errors.length} error(s)):`);
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}
console.log(`Question bank OK: ${bank.length} questions, ${byMock.size} mocks, ${new Set(bank.map((q) => q.chapter)).size} chapters covered.`);
