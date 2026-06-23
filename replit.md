# StoryboardGen

Transforme des lyrics ou du texte en 20 scènes visuelles générées par IA — images de personnage éditées + prompts d'animation — livrés dans un fichier ZIP.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/storyboard-gen run dev` — run the frontend (port 19662)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 + multer (file upload) + jszip (ZIP generation)
- Frontend: React + Vite + Tailwind + shadcn/ui
- AI Text: https://delfaapiai.vercel.app/ai/copilot
- AI Images: https://gem-tw6a.onrender.com/generate + /edit
- Build: esbuild (API), Vite (frontend)

## Where things live

- `artifacts/api-server/src/routes/jobs.ts` — all job logic (lyrics splitting, image generation, ZIP)
- `artifacts/storyboard-gen/src/pages/Home.tsx` — full frontend workflow
- `lib/api-spec/openapi.yaml` — API contract (source of truth)
- `lib/api-client-react/` — generated React Query hooks
- `lib/api-zod/` — generated Zod schemas

## Architecture decisions

- Jobs stored in-memory (Map) — stateless, no DB needed. Lost on restart. Fine for this use case.
- Job images stored on disk at `dist/job-images/<jobId>/` — ephemeral on Render free tier.
- In production, the API server also serves the built React frontend (single Render service).
- Images generated in batches of 5 (parallel) using the `/edit` endpoint with the character as base.
- Animation prompts written as plain paragraphs (no labels) in `animation_prompts.txt` inside the ZIP.

## Déploiement Render

Le projet est prêt pour Render via `render.yaml` à la racine.

**Étapes :**
1. Push le code sur GitHub
2. Sur [render.com](https://render.com) → New → Blueprint
3. Connecter le repo GitHub → Render lit `render.yaml` automatiquement
4. Le service `storyboard-gen` se crée avec toutes les variables d'environnement
5. Le build installe les dépendances, build le frontend, build l'API, puis démarre

**Commandes Render (auto via render.yaml) :**
- Build : `pnpm install --frozen-lockfile && BASE_PATH=/ pnpm --filter @workspace/storyboard-gen run build && pnpm --filter @workspace/api-server run build`
- Start : `node --enable-source-maps artifacts/api-server/dist/index.mjs`
- Health check : `/api/healthz`
- Variables : `NODE_ENV=production`, `PORT=10000`

## Gotchas

- Le frontend Vite a besoin de `BASE_PATH` et `PORT` à l'exécution (dev) mais seulement `BASE_PATH` au build (prod).
- Les ports 8080 / 19662 sont parfois bloqués par d'anciens processus — les scripts `dev` font automatiquement `fuser -k` avant de démarrer.
- Ne pas appeler `pnpm run dev` à la racine — pas de script root `dev` par design.
