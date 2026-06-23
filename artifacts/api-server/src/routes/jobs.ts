import { Router } from "express";
import multer from "multer";
import JSZip from "jszip";
import axios from "axios";
import { randomUUID } from "crypto";
import path from "path";
import fs from "fs";
import { logger } from "../lib/logger";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const TEXT_AI_URL = "https://delfaapiai.vercel.app/ai/copilot";
const IMAGE_EDIT_URL = "https://gem-tw6a.onrender.com/edit";
const IMAGE_GEN_URL = "https://gem-tw6a.onrender.com/generate";

const JOBS_DIR = path.join(process.cwd(), "dist", "jobs");
if (!fs.existsSync(JOBS_DIR)) fs.mkdirSync(JOBS_DIR, { recursive: true });

interface Scene {
  index: number;
  text: string;
  imagePrompt: string;
  animationPrompt: string;
  imageReady: boolean;
}

interface Job {
  id: string;
  status: "processing_prompts" | "generating_images" | "done" | "error";
  progress: number;
  total: number;
  scenes: Scene[];
  errorMessage: string | null;
  createdAt: string;
}

const jobs = new Map<string, Job>();

function jobDir(id: string) {
  return path.join(JOBS_DIR, id);
}
function stateFile(id: string) {
  return path.join(jobDir(id), "state.json");
}
function charFile(id: string) {
  return path.join(jobDir(id), "character.jpg");
}
function imgFile(id: string, index: number) {
  return path.join(jobDir(id), "images", `scene_${String(index).padStart(2, "0")}.jpg`);
}

function saveJob(job: Job) {
  try {
    const dir = jobDir(job.id);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(stateFile(job.id), JSON.stringify(job, null, 2));
  } catch (e) {
    logger.warn({ err: e, jobId: job.id }, "Failed to persist job state");
  }
}

function loadAllJobs() {
  try {
    if (!fs.existsSync(JOBS_DIR)) return;
    for (const id of fs.readdirSync(JOBS_DIR)) {
      const sf = path.join(JOBS_DIR, id, "state.json");
      if (fs.existsSync(sf)) {
        const job = JSON.parse(fs.readFileSync(sf, "utf-8")) as Job;
        jobs.set(job.id, job);
      }
    }
    logger.info({ count: jobs.size }, "Loaded persisted jobs from disk");
  } catch (e) {
    logger.warn({ err: e }, "Failed to load persisted jobs");
  }
}

loadAllJobs();

async function callTextAI(message: string): Promise<string> {
  const res = await axios.get(TEXT_AI_URL, {
    params: { message, model: "default" },
    timeout: 90000,
  });
  const data = res.data;
  if (typeof data === "string") return data;
  // Primary field used by this API
  if (data?.answer) return String(data.answer);
  if (data?.message) return String(data.message);
  if (data?.response) return String(data.response);
  if (data?.reply) return String(data.reply);
  if (data?.text) return String(data.text);
  return JSON.stringify(data);
}

async function processLyricsAndGenerate(jobId: string, lyrics: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  try {
    const prompt =
      `You are a creative director. Split this text into exactly 20 sections. ` +
      `For each section generate:\n` +
      `1. imagePrompt: vivid cinematic visual description (environment/action/mood/lighting, no character description)\n` +
      `2. animationPrompt: English camera/motion direction, pure animation instruction\n\n` +
      `Respond ONLY in this exact JSON format (no markdown, no extra text):\n` +
      `{"scenes":[{"index":1,"text":"...","imagePrompt":"...","animationPrompt":"..."},...]}` +
      `\n\nText:\n${lyrics}`;

    const response = await callTextAI(prompt);
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("AI returned no valid JSON");

    const parsed: { scenes: Array<{ index: number; text: string; imagePrompt: string; animationPrompt: string }> } =
      JSON.parse(jsonMatch[0]);

    if (!parsed.scenes?.length) throw new Error("AI returned no scenes");

    const scenes: Scene[] = parsed.scenes.slice(0, 20).map((s, i) => ({
      index: i + 1,
      text: s.text || "",
      imagePrompt: s.imagePrompt || "",
      animationPrompt: s.animationPrompt || "",
      imageReady: false,
    }));

    while (scenes.length < 20) {
      const last = scenes[scenes.length - 1];
      scenes.push({ index: scenes.length + 1, text: last.text, imagePrompt: last.imagePrompt, animationPrompt: last.animationPrompt, imageReady: false });
    }

    job.scenes = scenes;
    job.status = "generating_images";
    job.total = 20;
    saveJob(job);

    await generateImages(jobId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err, jobId }, "Failed in processLyricsAndGenerate");
    job.status = "error";
    job.errorMessage = `Échec de la génération des scènes : ${msg}`;
    saveJob(job);
  }
}

async function generateImages(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  const charPath = charFile(jobId);
  if (!fs.existsSync(charPath)) {
    job.status = "error";
    job.errorMessage = "Character image not found on disk";
    saveJob(job);
    return;
  }

  const imagesDir = path.join(jobDir(jobId), "images");
  if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });

  const characterBase64 = fs.readFileSync(charPath).toString("base64");

  const BATCH_SIZE = 5;
  for (let i = 0; i < job.scenes.length; i += BATCH_SIZE) {
    const batch = job.scenes.slice(i, Math.min(i + BATCH_SIZE, job.scenes.length));

    await Promise.all(
      batch.map(async (scene) => {
        const currentJob = jobs.get(jobId);
        if (!currentJob || currentJob.status === "error") return;

        try {
          const res = await axios.post(
            IMAGE_EDIT_URL,
            { prompt: scene.imagePrompt, image: characterBase64, format: "jpg" },
            { responseType: "arraybuffer", timeout: 180000 }
          );
          fs.writeFileSync(imgFile(jobId, scene.index), Buffer.from(res.data));
          scene.imageReady = true;
          currentJob.progress += 1;
          saveJob(currentJob);
        } catch {
          try {
            const genRes = await axios.post(
              IMAGE_GEN_URL,
              { prompt: scene.imagePrompt, ratio: "1:1", format: "jpg" },
              { responseType: "arraybuffer", timeout: 180000 }
            );
            fs.writeFileSync(imgFile(jobId, scene.index), Buffer.from(genRes.data));
            scene.imageReady = true;
            const j2 = jobs.get(jobId);
            if (j2) { j2.progress += 1; saveJob(j2); }
          } catch (err2) {
            logger.error({ err: err2, sceneIndex: scene.index, jobId }, "Image generation failed");
          }
        }
      })
    );
  }

  const finalJob = jobs.get(jobId);
  if (finalJob && finalJob.status !== "error") {
    finalJob.status = "done";
    saveJob(finalJob);
  }
}

router.post("/jobs", upload.single("character"), async (req, res) => {
  const lyrics = (req.body as { lyrics?: string }).lyrics?.trim();
  if (!lyrics) {
    res.status(400).json({ error: "Le champ 'lyrics' est requis" });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: "L'image du personnage est requise" });
    return;
  }

  const jobId = randomUUID();
  const dir = jobDir(jobId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(charFile(jobId), req.file.buffer);

  const job: Job = {
    id: jobId,
    status: "processing_prompts",
    progress: 0,
    total: 20,
    scenes: [],
    errorMessage: null,
    createdAt: new Date().toISOString(),
  };
  jobs.set(jobId, job);
  saveJob(job);

  processLyricsAndGenerate(jobId, lyrics).catch((err) => {
    logger.error({ err, jobId }, "Unhandled error");
    const j = jobs.get(jobId);
    if (j) { j.status = "error"; j.errorMessage = "Erreur interne"; saveJob(j); }
  });

  res.status(201).json(serializeJob(job));
});

router.get("/jobs/:jobId", (req, res) => {
  const jobId = req.params["jobId"] as string;
  const job = jobs.get(jobId);
  if (!job) {
    const sf = stateFile(jobId);
    if (fs.existsSync(sf)) {
      try {
        const loaded = JSON.parse(fs.readFileSync(sf, "utf-8")) as Job;
        jobs.set(jobId, loaded);
        res.json(serializeJob(loaded));
        return;
      } catch { /* fall through */ }
    }
    res.status(404).json({ error: "Job introuvable" });
    return;
  }
  res.json(serializeJob(job));
});

router.get("/jobs/:jobId/download", async (req, res) => {
  const jobId = req.params["jobId"] as string;
  const job = jobs.get(jobId);
  if (!job || job.status !== "done") {
    res.status(404).json({ error: "Job non terminé ou introuvable" });
    return;
  }

  const zip = new JSZip();

  for (const scene of job.scenes) {
    const p = imgFile(jobId, scene.index);
    if (fs.existsSync(p)) {
      zip.file(`scene_${String(scene.index).padStart(2, "0")}.jpg`, fs.readFileSync(p));
    }
  }

  const animationPrompts = job.scenes
    .map((s) => s.animationPrompt.trim())
    .filter(Boolean)
    .join("\n\n");

  zip.file("animation_prompts.txt", animationPrompts);

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="storyboard_${jobId.slice(0, 8)}.zip"`);
  res.send(zipBuffer);
});

function serializeJob(job: Job) {
  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    total: job.total,
    scenes: job.scenes.map((s) => ({
      index: s.index,
      text: s.text,
      imagePrompt: s.imagePrompt,
      animationPrompt: s.animationPrompt,
      imageReady: s.imageReady,
    })),
    errorMessage: job.errorMessage ?? null,
    createdAt: job.createdAt,
  };
}

export default router;
