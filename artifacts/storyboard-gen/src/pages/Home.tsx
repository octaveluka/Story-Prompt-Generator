import { useState, useEffect, useRef } from "react";
import { useGetJob, getGetJobQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import {
  Loader2, UploadCloud, Film, Download, ChevronRight,
  AlertCircle, FileText, ImageIcon, Video, X,
} from "lucide-react";

const JOB_STORAGE_KEY = "storyboard_job_id";

export default function Home() {
  const [jobId, setJobId] = useState<string | null>(() => localStorage.getItem(JOB_STORAGE_KEY));
  const [lyrics, setLyrics] = useState("");
  const [characterFile, setCharacterFile] = useState<File | null>(null);
  const [characterPreview, setCharacterPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: job, error: jobError } = useGetJob(jobId ?? "", {
    query: {
      enabled: !!jobId,
      queryKey: getGetJobQueryKey(jobId ?? ""),
      retry: 1,
    },
  });

  // If job is gone from server (404 after restart), reset to form
  useEffect(() => {
    if (jobError) {
      localStorage.removeItem(JOB_STORAGE_KEY);
      setJobId(null);
    }
  }, [jobError]);

  // Polling while in progress
  useEffect(() => {
    if (!jobId || !job) return;
    if (job.status === "done" || job.status === "error") return;

    const id = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(jobId) });
    }, 2000);
    return () => clearInterval(id);
  }, [jobId, job?.status, queryClient]);

  // Persist jobId to localStorage
  useEffect(() => {
    if (jobId) localStorage.setItem(JOB_STORAGE_KEY, jobId);
    else localStorage.removeItem(JOB_STORAGE_KEY);
  }, [jobId]);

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
      setJobId(data.id);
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

  function startOver() {
    setJobId(null);
    setLyrics("");
    setCharacterFile(null);
    setCharacterPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  // Determine which screen to show
  const showForm = !jobId || (!job && !jobError);
  const showProcessing = !!job && (job.status === "processing_prompts" || job.status === "generating_images");
  const showDone = !!job && job.status === "done";
  const showError = !!job && job.status === "error";

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      {/* Header */}
      <header className="border-b border-border/50 bg-background sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 text-primary">
            <Film className="h-6 w-6" />
            <h1 className="text-xl font-bold tracking-tighter" style={{ fontFamily: "var(--font-display)" }}>
              STORYBOARD<span className="text-foreground">GEN</span>
            </h1>
          </div>
          {job && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-muted-foreground hidden sm:block">
                JOB_{job.id.substring(0, 8)}
              </span>
              {(showDone || showError) && (
                <Button variant="ghost" size="sm" onClick={startOver} className="text-xs text-muted-foreground">
                  Nouvelle création
                </Button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="container mx-auto px-4 py-10 max-w-5xl">

        {/* FORM — lyrics + character */}
        {showForm && (
          <div className="space-y-6">
            <div className="text-center max-w-2xl mx-auto mb-8">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl" style={{ fontFamily: "var(--font-display)" }}>
                From Lyrics to Lens.
              </h2>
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
                    data-testid="input-lyrics"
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
                        data-testid="button-remove-character"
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
                        data-testid="upload-character"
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
              data-testid="button-generate"
              size="lg"
              className="w-full h-14 text-base tracking-wide font-medium bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleSubmit}
              disabled={isSubmitting || !lyrics.trim() || !characterFile}
            >
              {isSubmitting ? (
                <><Loader2 className="mr-2 h-5 w-5 animate-spin" />Démarrage...</>
              ) : (
                <>Générer 20 scènes<ChevronRight className="ml-2 h-5 w-5" /></>
              )}
            </Button>
          </div>
        )}

        {/* LOADING — waiting for job data to load */}
        {jobId && !job && !jobError && (
          <div className="flex flex-col items-center justify-center py-32 space-y-4">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
            <p className="text-muted-foreground text-sm">Chargement du job...</p>
          </div>
        )}

        {/* PROCESSING — prompts or images */}
        {showProcessing && (
          <div className="flex flex-col items-center justify-center py-20 space-y-8 text-center">
            <div className="relative">
              <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
              <Loader2 className="w-14 h-14 animate-spin text-primary relative z-10" />
            </div>

            {job.status === "processing_prompts" && (
              <div className="space-y-2">
                <h3 className="text-2xl font-bold" style={{ fontFamily: "var(--font-display)" }}>Analyse du texte</h3>
                <p className="text-muted-foreground max-w-sm mx-auto text-sm">
                  L'IA découpe ton texte en 20 scènes et génère les prompts visuels et d'animation.
                </p>
              </div>
            )}

            {job.status === "generating_images" && (
              <div className="w-full max-w-lg space-y-6">
                <div className="space-y-2">
                  <h3 className="text-2xl font-bold" style={{ fontFamily: "var(--font-display)" }}>Génération des images</h3>
                  <p className="text-muted-foreground text-sm">Environ 3–5 min. Tu peux fermer cette page.</p>
                </div>
                <div className="bg-card/40 p-6 rounded-2xl border border-border/50 space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <div className="text-xs font-mono text-primary mb-1">RENDU EN COURS</div>
                      <div className="text-3xl font-bold" style={{ fontFamily: "var(--font-display)" }}>
                        {job.progress} <span className="text-muted-foreground text-xl">/ {job.total}</span>
                      </div>
                    </div>
                    <div className="text-sm text-muted-foreground font-mono">
                      {Math.round((job.progress / job.total) * 100)}%
                    </div>
                  </div>
                  <Progress value={(job.progress / job.total) * 100} className="h-2 rounded-full bg-muted/50" />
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
            )}

            <p className="text-xs text-muted-foreground/50">
              Ferme cette page si tu veux — reviens plus tard pour télécharger ton ZIP.
            </p>
          </div>
        )}

        {/* DONE */}
        {showDone && job && (
          <div className="max-w-lg mx-auto pt-16 text-center space-y-8">
            <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto border border-primary/30">
              <Film className="w-10 h-10 text-primary" />
            </div>
            <div>
              <h2 className="text-3xl font-bold" style={{ fontFamily: "var(--font-display)" }}>Rendu terminé</h2>
              <p className="text-muted-foreground mt-2 text-sm">
                20 scènes générées. Le ZIP contient tes images + les prompts d'animation.
              </p>
            </div>

            <div className="bg-card/40 border border-border/40 rounded-xl p-4 text-left space-y-2 font-mono text-sm">
              <div className="flex justify-between border-b border-border/20 pb-2">
                <span className="flex items-center gap-2 text-foreground/80"><ImageIcon className="w-4 h-4 text-primary" /> scene_01…scene_20.jpg</span>
                <span className="text-muted-foreground">20 fichiers</span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="flex items-center gap-2 text-foreground/80"><Video className="w-4 h-4 text-primary" /> animation_prompts.txt</span>
                <span className="text-muted-foreground">20 blocs</span>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <Button
                data-testid="button-download"
                size="lg"
                className="w-full h-13 text-base font-medium bg-primary text-primary-foreground hover:bg-primary/90"
                asChild
              >
                <a href={`/api/jobs/${job.id}/download`} download>
                  <Download className="mr-2 h-5 w-5" />
                  Télécharger le ZIP
                </a>
              </Button>
              <Button data-testid="button-start-over" variant="outline" size="lg" className="w-full" onClick={startOver}>
                Nouvelle création
              </Button>
            </div>
          </div>
        )}

        {/* ERROR */}
        {showError && job && (
          <div className="max-w-md mx-auto pt-24 text-center space-y-6">
            <AlertCircle className="w-14 h-14 text-destructive mx-auto" />
            <h2 className="text-2xl font-bold text-destructive" style={{ fontFamily: "var(--font-display)" }}>Échec</h2>
            <p className="text-muted-foreground text-sm">{job.errorMessage ?? "Une erreur inattendue s'est produite."}</p>
            <Button variant="outline" onClick={startOver}>Recommencer</Button>
          </div>
        )}

      </main>
    </div>
  );
}
