import { useState, useEffect, useRef } from "react";
import { useGetJob, getGetJobQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Loader2, UploadCloud, Film, Download, ChevronRight,
  AlertCircle, FileText, ImageIcon, Video, X, Plus, Clock, History,
} from "lucide-react";

// ─── Storage ────────────────────────────────────────────────────────────────

const HISTORY_KEY = "storyboard_jobs_v2";

type StoredJobMeta = {
  id: string;
  createdAt: string;
  lyricsSnippet: string;
};

function loadHistory(): StoredJobMeta[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveHistory(h: StoredJobMeta[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 20)));
}

function addToHistory(meta: StoredJobMeta) {
  const h = loadHistory().filter((j) => j.id !== meta.id);
  saveHistory([meta, ...h]);
}

// ─── HistoryItem — fetches its own status ────────────────────────────────────

function HistoryItem({
  meta,
  isActive,
  onSelect,
}: {
  meta: StoredJobMeta;
  isActive: boolean;
  onSelect: () => void;
}) {
  const { data: job, error } = useGetJob(meta.id, {
    query: {
      retry: 0,
      staleTime: 60_000,
      queryKey: getGetJobQueryKey(meta.id),
    },
  });

  const status = error ? "expired" : job?.status ?? "loading";

  const badgeMap: Record<string, { label: string; className: string }> = {
    loading:           { label: "...",           className: "bg-muted text-muted-foreground" },
    processing_prompts:{ label: "Analyse",       className: "bg-blue-500/20 text-blue-400 border-blue-500/30" },
    generating_images: { label: "En cours",      className: "bg-amber-500/20 text-amber-400 border-amber-500/30" },
    done:              { label: "Terminé",        className: "bg-green-500/20 text-green-400 border-green-500/30" },
    error:             { label: "Erreur",         className: "bg-red-500/20 text-red-400 border-red-500/30" },
    expired:           { label: "Expiré",         className: "bg-muted/50 text-muted-foreground" },
  };

  const badge = badgeMap[status] ?? badgeMap["loading"];
  const date = new Date(meta.createdAt);
  const dateStr = date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
  const timeStr = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  return (
    <button
      onClick={onSelect}
      className={`w-full text-left p-3 rounded-lg border transition-all group flex items-start gap-3 ${
        isActive
          ? "bg-primary/10 border-primary/40 text-foreground"
          : "bg-card/30 border-border/30 hover:bg-card/60 hover:border-border/60 text-foreground/80"
      }`}
    >
      <div className="mt-0.5 shrink-0">
        {status === "loading" ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
        ) : status === "generating_images" || status === "processing_prompts" ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
        ) : status === "done" ? (
          <Film className="w-3.5 h-3.5 text-green-400" />
        ) : (
          <Clock className="w-3.5 h-3.5 text-muted-foreground" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-mono truncate">{meta.lyricsSnippet}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5">{dateStr} à {timeStr}</p>
      </div>
      <Badge className={`text-[9px] px-1.5 py-0 shrink-0 border ${badge.className}`}>
        {badge.label}
      </Badge>
    </button>
  );
}

// ─── JobView — shows progress or result for one job ──────────────────────────

function JobView({ jobId, onNewJob }: { jobId: string; onNewJob: () => void }) {
  const queryClient = useQueryClient();
  const { data: job, error } = useGetJob(jobId, {
    query: {
      enabled: true,
      queryKey: getGetJobQueryKey(jobId),
      retry: 1,
    },
  });

  useEffect(() => {
    if (!job) return;
    if (job.status === "done" || job.status === "error") return;
    const id = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(jobId) });
    }, 2000);
    return () => clearInterval(id);
  }, [jobId, job?.status, queryClient]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-6 text-center">
        <AlertCircle className="w-12 h-12 text-muted-foreground" />
        <div>
          <h3 className="font-semibold">Job introuvable</h3>
          <p className="text-sm text-muted-foreground mt-1">Ce job a expiré ou n'existe plus sur le serveur.</p>
        </div>
        <Button variant="outline" onClick={onNewJob}>Nouvelle création</Button>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Chargement du job...</p>
      </div>
    );
  }

  if (job.status === "processing_prompts") {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-8 text-center">
        <div className="relative">
          <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
          <Loader2 className="w-14 h-14 animate-spin text-primary relative z-10" />
        </div>
        <div className="space-y-2">
          <h3 className="text-2xl font-bold">Analyse du texte</h3>
          <p className="text-muted-foreground max-w-sm text-sm">
            L'IA découpe ton texte en 20 scènes et génère les prompts visuels et d'animation.
          </p>
        </div>
        <p className="text-xs text-muted-foreground/50">Tu peux fermer cette page — reviens plus tard.</p>
      </div>
    );
  }

  if (job.status === "generating_images") {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-8 text-center">
        <div className="relative">
          <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
          <Loader2 className="w-14 h-14 animate-spin text-primary relative z-10" />
        </div>
        <div className="w-full max-w-lg space-y-6">
          <div className="space-y-2">
            <h3 className="text-2xl font-bold">Génération des images</h3>
            <p className="text-muted-foreground text-sm">Environ 3–5 min. Tu peux fermer cette page et revenir.</p>
          </div>
          <div className="bg-card/40 p-6 rounded-2xl border border-border/50 space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <div className="text-xs font-mono text-primary mb-1">RENDU EN COURS</div>
                <div className="text-3xl font-bold">
                  {job.progress} <span className="text-muted-foreground text-xl">/ {job.total}</span>
                </div>
              </div>
              <div className="text-sm text-muted-foreground font-mono">
                {Math.round((job.progress / job.total) * 100)}%
              </div>
            </div>
            <Progress value={(job.progress / job.total) * 100} className="h-2 rounded-full" />
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 20 }).map((_, i) => (
              <div
                key={i}
                className={`aspect-square rounded border transition-all duration-300 ${
                  i < job.progress
                    ? "bg-primary/30 border-primary/50"
                    : i === job.progress
                    ? "bg-muted border-primary animate-pulse"
                    : "bg-muted/10 border-border/30"
                }`}
              />
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground/50">Ferme cette page — utilise l'historique pour suivre la progression.</p>
      </div>
    );
  }

  if (job.status === "done") {
    return (
      <div className="max-w-lg mx-auto pt-10 text-center space-y-8">
        <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto border border-primary/30">
          <Film className="w-10 h-10 text-primary" />
        </div>
        <div>
          <h2 className="text-3xl font-bold">Rendu terminé</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            20 scènes générées. Le ZIP contient tes images + les prompts d'animation.
          </p>
        </div>
        <div className="bg-card/40 border border-border/40 rounded-xl p-4 text-left space-y-2 font-mono text-sm">
          <div className="flex justify-between border-b border-border/20 pb-2">
            <span className="flex items-center gap-2 text-foreground/80">
              <ImageIcon className="w-4 h-4 text-primary" /> scene_01…scene_20.jpg
            </span>
            <span className="text-muted-foreground">20 fichiers</span>
          </div>
          <div className="flex justify-between pt-1">
            <span className="flex items-center gap-2 text-foreground/80">
              <Video className="w-4 h-4 text-primary" /> animation_prompts.txt
            </span>
            <span className="text-muted-foreground">20 blocs</span>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <Button size="lg" className="w-full h-13 text-base font-medium" asChild>
            <a href={`/api/jobs/${job.id}/download`} download>
              <Download className="mr-2 h-5 w-5" />
              Télécharger le ZIP
            </a>
          </Button>
          <Button variant="outline" size="lg" className="w-full" onClick={onNewJob}>
            <Plus className="mr-2 h-4 w-4" /> Nouvelle création
          </Button>
        </div>
      </div>
    );
  }

  if (job.status === "error") {
    return (
      <div className="max-w-md mx-auto pt-20 text-center space-y-6">
        <AlertCircle className="w-14 h-14 text-destructive mx-auto" />
        <h2 className="text-2xl font-bold text-destructive">Échec</h2>
        <p className="text-muted-foreground text-sm">{job.errorMessage ?? "Une erreur inattendue s'est produite."}</p>
        <Button variant="outline" onClick={onNewJob}>Recommencer</Button>
      </div>
    );
  }

  return null;
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Home() {
  const [history, setHistory] = useState<StoredJobMeta[]>(() => loadHistory());
  const [selectedJobId, setSelectedJobId] = useState<string | null>(() => loadHistory()[0]?.id ?? null);
  const [showForm, setShowForm] = useState<boolean>(() => loadHistory().length === 0);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [lyrics, setLyrics] = useState("");
  const [characterFile, setCharacterFile] = useState<File | null>(null);
  const [characterPreview, setCharacterPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCharacterFile(file);
    setCharacterPreview(URL.createObjectURL(file));
  }

  function removeFile() {
    setCharacterFile(null);
    setCharacterPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit() {
    if (!lyrics.trim()) {
      toast({ title: "Texte requis", description: "Colle tes lyrics ou ton texte.", variant: "destructive" });
      return;
    }
    if (!characterFile) {
      toast({ title: "Personnage requis", description: "Upload une image de ton personnage.", variant: "destructive" });
      return;
    }
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("lyrics", lyrics.trim());
      formData.append("character", characterFile);
      const res = await fetch("/api/jobs", { method: "POST", body: formData });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Erreur inconnue" })) as { error: string };
        throw new Error(err.error);
      }
      const data = await res.json() as { id: string };

      const meta: StoredJobMeta = {
        id: data.id,
        createdAt: new Date().toISOString(),
        lyricsSnippet: lyrics.trim().substring(0, 80),
      };
      addToHistory(meta);
      const updated = loadHistory();
      setHistory(updated);
      setSelectedJobId(data.id);
      setShowForm(false);
      setLyrics("");
      setCharacterFile(null);
      setCharacterPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      toast({
        title: "Échec du démarrage",
        description: err instanceof Error ? err.message : "Réessaie.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function openNewForm() {
    setShowForm(true);
    setSelectedJobId(null);
    setHistoryOpen(false);
  }

  function selectJob(id: string) {
    setSelectedJobId(id);
    setShowForm(false);
    setHistoryOpen(false);
  }

  const hasHistory = history.length > 0;

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      {/* Header */}
      <header className="border-b border-border/50 bg-background sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-primary shrink-0">
            <Film className="h-6 w-6" />
            <h1 className="text-xl font-bold tracking-tighter">
              STORYBOARD<span className="text-foreground">GEN</span>
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {hasHistory && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-2 text-muted-foreground"
                onClick={() => setHistoryOpen((o) => !o)}
              >
                <History className="w-4 h-4" />
                <span className="hidden sm:inline">Historique</span>
                <Badge className="text-[10px] px-1.5 py-0 bg-primary/20 text-primary border-primary/30 border">
                  {history.length}
                </Badge>
              </Button>
            )}
            <Button
              size="sm"
              className="gap-2"
              onClick={openNewForm}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Nouveau</span>
            </Button>
          </div>
        </div>
      </header>

      {/* History drawer (mobile-friendly) */}
      {historyOpen && (
        <div className="border-b border-border/50 bg-card/20">
          <div className="container mx-auto px-4 py-4 max-w-5xl">
            <p className="text-xs font-mono text-muted-foreground mb-3 uppercase tracking-wider">
              Historique — {history.length} job{history.length > 1 ? "s" : ""}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {history.map((meta) => (
                <HistoryItem
                  key={meta.id}
                  meta={meta}
                  isActive={meta.id === selectedJobId}
                  onSelect={() => selectJob(meta.id)}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <main className="container mx-auto px-4 py-10 max-w-5xl">

        {/* FORM */}
        {showForm && (
          <div className="space-y-6">
            <div className="text-center max-w-2xl mx-auto mb-8">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">From Lyrics to Lens.</h2>
              <p className="text-muted-foreground text-base mt-3">
                Colle ton texte, upload ton personnage — on génère 20 scènes et un ZIP prêt à animer.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {/* Lyrics */}
              <Card className="border-border/50 bg-card/50">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileText className="w-4 h-4 text-primary" />
                    Lyrics / Texte
                  </CardTitle>
                  <CardDescription className="text-sm">Le texte à transformer en storyboard.</CardDescription>
                </CardHeader>
                <CardContent>
                  <Textarea
                    placeholder="Fade in. La ville dort, mais les néons brillent..."
                    className="min-h-[240px] resize-none font-mono text-sm bg-background/50 border-border/50"
                    value={lyrics}
                    onChange={(e) => setLyrics(e.target.value)}
                    disabled={isSubmitting}
                  />
                </CardContent>
              </Card>

              {/* Character upload */}
              <Card className="border-border/50 bg-card/50">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ImageIcon className="w-4 h-4 text-primary" />
                    Personnage
                  </CardTitle>
                  <CardDescription className="text-sm">Image intégrée dans chaque scène.</CardDescription>
                </CardHeader>
                <CardContent>
                  {characterPreview ? (
                    <div className="relative rounded-xl overflow-hidden border border-primary/30 aspect-square group">
                      <img src={characterPreview} alt="Personnage" className="w-full h-full object-cover" />
                      <button
                        onClick={removeFile}
                        className="absolute top-2 right-2 bg-background/80 rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity border border-border/50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div className="absolute bottom-0 left-0 right-0 bg-background/80 text-xs text-center py-1 font-mono truncate px-2">
                        {characterFile?.name}
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border/50 bg-muted/10 hover:bg-muted/20 hover:border-primary/40 transition-colors text-center p-8 cursor-pointer aspect-square relative">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        disabled={isSubmitting}
                      />
                      <div className="space-y-3 pointer-events-none">
                        <div className="w-12 h-12 rounded-full bg-background border border-border/50 flex items-center justify-center mx-auto">
                          <UploadCloud className="w-6 h-6 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-sm">Cliquer ou glisser</p>
                          <p className="text-xs text-muted-foreground mt-1">JPEG, PNG — max 20 Mo</p>
                        </div>
                      </div>
                    </label>
                  )}
                </CardContent>
              </Card>
            </div>

            <Button
              size="lg"
              className="w-full h-14 text-base tracking-wide font-medium"
              onClick={handleSubmit}
              disabled={isSubmitting || !lyrics.trim() || !characterFile}
            >
              {isSubmitting ? (
                <><Loader2 className="mr-2 h-5 w-5 animate-spin" />Démarrage...</>
              ) : (
                <>Générer 20 scènes<ChevronRight className="ml-2 h-5 w-5" /></>
              )}
            </Button>

            {/* Quick history preview at the bottom of the form */}
            {hasHistory && (
              <div className="pt-6 border-t border-border/30">
                <p className="text-xs font-mono text-muted-foreground mb-3 uppercase tracking-wider flex items-center gap-2">
                  <History className="w-3.5 h-3.5" /> Reprendre un job
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {history.slice(0, 4).map((meta) => (
                    <HistoryItem
                      key={meta.id}
                      meta={meta}
                      isActive={false}
                      onSelect={() => selectJob(meta.id)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* JOB VIEW */}
        {!showForm && selectedJobId && (
          <JobView jobId={selectedJobId} onNewJob={openNewForm} />
        )}

        {/* Empty state (no history, no form shown somehow) */}
        {!showForm && !selectedJobId && (
          <div className="flex flex-col items-center justify-center py-32 gap-6 text-center">
            <Film className="w-12 h-12 text-muted-foreground/40" />
            <div>
              <h3 className="font-semibold text-muted-foreground">Aucun job sélectionné</h3>
            </div>
            <Button onClick={openNewForm}><Plus className="mr-2 w-4 h-4" />Créer mon premier storyboard</Button>
          </div>
        )}

      </main>
    </div>
  );
}
