import { Router } from "express";
import multer from "multer";
import JSZip from "jszip";
import axios from "axios";
import { randomUUID } from "crypto";
import path from "path";
import fs from "fs";
import { logger } from "../lib/logger";
import { CreateJobBody } from "@workspace/api-zod";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const TEXT_AI_URL = "https://delfaapiai.vercel.app/ai/copilot";
const IMAGE_GEN_URL = "https://gem-tw6a.onrender.com/generate";
const IMAGE_EDIT_URL = "https://gem-tw6a.onrender.com/edit";

const IMAGES_DIR = path.join(process.cwd(), "dist", "job-images");
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true });

interface Scene {
  index: number;
  text: string;
  imagePrompt: string;
  animationPrompt: string;
  imageReady: boolean;
}

interface Job {
  id: string;
  status: "processing_prompts" | "ready_for_character" | "generating_images" | "done" | "error";
  progress: number;
  total: number;
  scenes: Scene[];
  errorMessage: string | null;
  createdAt: string;
  characterBuffer?: Buffer;
}

const jobs = new Map<string, Job>();

async function callTextAI(message: string): Promise<string> {
  const res = await axios.get(TEXT_AI_URL, {
    params: { message, model: "default" },
    timeout: 60000,
  });
  const data = res.data;
  if (typeof data === "string") return data;
  if (data?.message) return String(data.message);
  if (data?.response) return String(data.response);
  if (data?.reply) return String(data.reply);
  if (data?.text) return String(data.text);
  return JSON.stringify(data);
}

async function processLyrics(jobId: string, lyrics: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  try {
    const splitPrompt = `You are a creative director. I will give you a text (lyrics or prose). Split it into exactly 20 sections, distributing the content as evenly as possible. For each section, generate:
1. An image prompt (vivid, cinematic, visual description of the scene — no character description, just environment/action/mood/lighting)
2. An animation prompt in English (camera movement, motion, timing — pure animation direction, no labels, just the instruction)

Respond ONLY in this exact JSON format (no markdown, no explanation):
{"scenes":[{"index":1,"text":"section text","imagePrompt":"image prompt","animationPrompt":"animation prompt"},...]}`

    const combinedMessage = splitPrompt + "\n\nText:\n" + lyrics;
    const response = await callTextAI(combinedMessage);

    let parsed: { scenes: Array<{ index: number; text: string; imagePrompt: string; animationPrompt: string }> };

    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("AI returned no valid JSON");
    parsed = JSON.parse(jsonMatch[0]);

    if (!parsed.scenes || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      throw new Error("AI returned no scenes");
    }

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
    job.status = "ready_for_character";
    job.total = 20;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err, jobId }, "Failed to process lyrics");
    job.status = "error";
    job.errorMessage = `Failed to generate scenes: ${msg}`;
  }
}

async function generateImages(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job || !job.characterBuffer) return;

  const jobImagesDir = path.join(IMAGES_DIR, jobId);
  if (!fs.existsSync(jobImagesDir)) fs.mkdirSync(jobImagesDir, { recursive: true });

  const characterBase64 = job.characterBuffer.toString("base64");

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

          const imgPath = path.join(jobImagesDir, `scene_${String(scene.index).padStart(2, "0")}.jpg`);
          fs.writeFileSync(imgPath, Buffer.from(res.data));
          scene.imageReady = true;
          currentJob.progress += 1;
        } catch (err: unknown) {
          logger.warn({ err, sceneIndex: scene.index, jobId }, "Image edit failed, trying generate");
          try {
            const genRes = await axios.post(
              IMAGE_GEN_URL,
              { prompt: scene.imagePrompt, ratio: "1:1", format: "jpg" },
              { responseType: "arraybuffer", timeout: 180000 }
            );
            const imgPath = path.join(jobImagesDir, `scene_${String(scene.index).padStart(2, "0")}.jpg`);
            fs.writeFileSync(imgPath, Buffer.from(genRes.data));
            scene.imageReady = true;
            const currentJob2 = jobs.get(jobId);
            if (currentJob2) currentJob2.progress += 1;
          } catch (err2: unknown) {
            logger.error({ err: err2, sceneIndex: scene.index, jobId }, "Image generation also failed");
          }
        }
      })
    );
  }

  const finalJob = jobs.get(jobId);
  if (finalJob && finalJob.status !== "error") {
    finalJob.status = "done";
  }
}

router.post("/jobs", async (req, res) => {
  const parsed = CreateJobBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { lyrics } = parsed.data;
  const jobId = randomUUID();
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

  processLyrics(jobId, lyrics).catch((err) => {
    logger.error({ err, jobId }, "Unhandled error in processLyrics");
    const j = jobs.get(jobId);
    if (j) { j.status = "error"; j.errorMessage = "Internal error"; }
  });

  res.status(201).json(serializeJob(job));
});

router.get("/jobs/:jobId", (req, res) => {
  const jobId = req.params["jobId"] as string;
  const job = jobs.get(jobId);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  res.json(serializeJob(job));
});

router.post("/jobs/:jobId/generate", upload.single("character"), async (req, res) => {
  const job = jobs.get(req.params["jobId"] as string);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  if (job.status !== "ready_for_character") {
    res.status(400).json({ error: `Job is not ready for character upload (status: ${job.status})` });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: "No character file uploaded" });
    return;
  }

  job.characterBuffer = req.file.buffer;
  job.status = "generating_images";
  job.progress = 0;

  generateImages(job.id).catch((err) => {
    logger.error({ err, jobId: job.id }, "Unhandled error in generateImages");
    const j = jobs.get(job.id);
    if (j) { j.status = "error"; j.errorMessage = "Image generation failed"; }
  });

  res.json(serializeJob(job));
});

router.get("/jobs/:jobId/download", async (req, res) => {
  const jobId = req.params["jobId"] as string;
  const job = jobs.get(jobId);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  if (job.status !== "done") {
    res.status(400).json({ error: `Job is not done yet (status: ${job.status})` });
    return;
  }

  const jobImagesDir = path.join(IMAGES_DIR, job.id);
  const zip = new JSZip();

  for (const scene of job.scenes) {
    const imgPath = path.join(jobImagesDir, `scene_${String(scene.index).padStart(2, "0")}.jpg`);
    if (fs.existsSync(imgPath)) {
      zip.file(`scene_${String(scene.index).padStart(2, "0")}.jpg`, fs.readFileSync(imgPath));
    }
  }

  const animationPrompts = job.scenes
    .map((s) => s.animationPrompt.trim())
    .filter(Boolean)
    .join("\n\n");

  zip.file("animation_prompts.txt", animationPrompts);

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="storyboard_${job.id.slice(0, 8)}.zip"`);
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
