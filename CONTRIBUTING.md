# Contributing to ResellOS

Thanks for your interest in contributing to ResellOS!

## Development Setup

1. Make sure you have **Node.js 22.5+** installed.
2. Fork the repository and clone your fork locally.
3. Install dependencies:
   ```bash
   npm install
   npm --prefix web install
   ```
4. Start the backend and frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:web
   ```

## Guidelines

- Keep user data and secrets out of commits (`data/` and `.env` are gitignored).
- Verify that `npm run build` completes cleanly with zero TypeScript errors before opening a pull request.
- Keep UI labels bilingual (English & German) where applicable.
- Write clear, focused pull requests describing what changed and why.

## Reporting Issues

Open a GitHub issue with steps to reproduce, expected vs. actual behavior, and your Node.js / OS version.
