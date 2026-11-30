# Life in the UK — Practice Mock Tests (MVP)

Practice mock tests based on the *Life in the UK* handbook, 3rd edition (2013).
These are original practice questions written in the style of the real test — they are
**not official or real exam questions**. The real test has 24 questions in 45 minutes
and you need 18 correct to pass.

## What this MVP does

- 5 distinct mock tests, 24 questions each (120 questions total), no question repeated across mocks
- Timed mocks: 45:00 countdown, score out of 24, pass at 18+
- Chapter practice: 10 untimed questions per handbook chapter
- Explanations + handbook reference for every question
- Wrong-answer review and weak-chapter breakdown
- Progress saved in the browser only (`localStorage` key `liuk-progress-v1`) — saved on this device only

## What it does NOT do (launch to-do)

Accounts, synced progress, payments / one-time unlock, lessons, flashcards, audio,
cheat sheets, adaptive training, ads.

## Tech stack

TypeScript everywhere. Vite + React + TypeScript for the web app, React Native + Expo
(same TypeScript) for mobile later. No backend, no database.

## Project structure

```
content/questions.json          # the ONLY place questions live (120 questions)
content/questions.schema.json   # JSON Schema for the bank
packages/engine/src/index.ts    # pure TypeScript test engine (no React/DOM/storage)
apps/web/                       # Vite React app (screens only, calls the engine)
scripts/validate-bank.mjs       # bank validation — fails the build on duplicates/overlap
.github/workflows/deploy.yml   # build + deploy to GitHub Pages
```

Rules for contributors / agents:
1. Never put question text in a screen file — only in `content/questions.json`.
2. Every question needs: id, mock, chapter, topic, handbookRef, type, question,
   options, correct, explanation, lastReviewed, difficulty.
3. A question belongs to exactly one mock. Retaking a mock shows the same 24
   questions (shuffled); new questions come from the next mock.
4. Base questions only on handbook facts. Do not copy handbook text verbatim.
   Where the handbook and today differ, teach the handbook fact and say so in
   the explanation.
5. Run `npm run validate` before committing — it fails on duplicate IDs,
   duplicate question text, mock overlap, a mock with != 24 questions, or a
   mock missing a chapter.

## Setup / run / build

```bash
npm install
npm run validate          # check the question bank
npm run build --workspace=apps/web   # validate + typecheck + Vite build
npm run dev --workspace=apps/web     # local dev server
```

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds `apps/web`
and deploys the static output to GitHub Pages. The site is static only — no
server, accounts or payments.
