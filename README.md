# LineraMind

LineraMind is a full-stack web application that combines AI capabilities with blockchain-inspired data verification.

## Features
- AI-powered question answering
- Simulated Linera microchain metadata for response verification
- (Optional) Interactive chat interface (streaming)
- (Optional) AI image generation

## Tech Stack
- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Vercel Functions (Node.js)
- Database: PostgreSQL (Drizzle ORM)
- AI: OpenAI-compatible API

## Local Development
1. Clone the repository
2. Install dependencies
   npm install
3. Copy env file and fill values
   cp .env.example .env
4. Run the dev server
   npm run dev

Note: The dev server uses the Express app in /server for local development.

## Deploying to Vercel (Frontend + Backend)
This repo is set up to deploy as:
- Static frontend built by Vite (output: dist)
- Backend endpoints as Vercel Functions in /api

Vercel setup:
1. Import the Git repo into Vercel
2. Framework preset: Vite
3. Root Directory: ./ (repo root)
4. Build Command: npm run build
5. Output Directory: dist
6. Add environment variables in Vercel Project Settings:
   - DATABASE_URL
   - AI_INTEGRATIONS_OPENAI_API_KEY (or OPENAI_API_KEY)
   - (Optional) AI_INTEGRATIONS_OPENAI_BASE_URL
   - (Optional) AI_INTEGRATIONS_OPENAI_MODEL
   - (Optional) AI_INTEGRATIONS_IMAGE_MODEL

The included vercel.json enables SPA deep linking.
