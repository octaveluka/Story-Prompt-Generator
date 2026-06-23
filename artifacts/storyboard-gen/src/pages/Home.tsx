import { useState, useEffect, useRef } from "react";
import { useGetJob, getGetJobQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { Loader2, UploadCloud, Film, Download, ChevronRight, AlertCircle, FileText, Image as ImageIcon, Video, X } from "lucide-react";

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

  const { data: job } = useGetJob(jobId ?? "", {
    query: {
      enabled: !!jobId,
      queryKey: getGetJobQueryKey(jobId ?? ""),
    },
  });

  useEffect(() => {
    if (!jobId || !job) return;
    if (job.status === "done" || job.status === "error") return;

    const id = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(jobId) });
    }, 2000);

    return () => clearInterval(id);
  }, [jobId, job?.status, queryClient]);

  useEffect(() => {
    if (jobId) {
      localStorage.setItem(JOB_STORAGE_KEY, jobId);
    } else {
      localStorage.removeItem(JOB_STORAGE_KEY);
    }
  }, [jobId]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCharacterFile(file);
    const url = URL.createObjectURL(file);
    setCharacterPreview(url);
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

  const isProcessing = job?.status === "processing_prompts" || job?.status === "generating_images";
  const isDone = job?.status === "done";
  const isError = job?.status === "error";

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      <header className="border-b border-border/50 bg-background/95 backdrop-blur sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 text-primary">
            <Film className="h-6 w-6" />
            <h1 className="text-xl font-bold tracking-tighter" style={{ fontFamily: "var(--font-display)" }}>
              STORYBOARD<span className="text-foreground">GEN</span>
            </h1>
          </div>
          {job && (
            <div className="flex items-center gap-4">
              <div className="text-sm font-mono text-muted-foreground flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                JOB_{job.id.substring(0, 8)}
              </div>
              {(isDone || isError) && (
                <Button variant="ghost" size="sm" onClick={startOver} className="text-muted-foreground text-xs">
                  Nouvelle création
                </Button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-5xl">

        {/* STEP 1 — Form (no active job) */}
        {!jobId && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <h2 className="text-4xl font-bold tracking-tight md:text-5xl" style={{ fontFamily: "var(--font-display)" }}>
                From Lyrics to Lens.
              </h2>
              <p className="text-muted-foreground text-lg mt-3">
                Colle ton texte, upload ton personnage — on génère 20 scènes et un ZIP prêt à animer.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Lyrics */}
              <Card className="border-border/50 bg-card/50 backdrop-blur-xl shadow-2xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <FileText className="w-5 h-5 text-primary" />
                    Lyrics / Texte
                  </CardTitle>
                  <CardDescription>Colle le texte à transformer en storyboard.</CardDescription>
                </CardHeader>
                <CardContent>
                  <Textarea
                    data-testid="input-lyrics"
                    placeholder="Fade in. La ville dort, mais les néons brillent..."
                    className="min-h-[280px] resize-none font-mono text-sm leading-relaxed bg-background/50 border-border/50 focus-visible:ring-primary/50"
                    value={lyrics}
                    onChange={(e) => setLyrics(e.target.value)}
                    disabled={isSubmitting}
                  />
                </CardContent>
              </Card>

              {/* Character upload */}
              <Card className="border-border/50 bg-card/50 backdrop-blur-xl shadow-2xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <ImageIcon className="w-5 h-5 text-primary" />
                    Personnage
                  </CardTitle>
                  <CardDescription>L'image de référence qui sera intégrée dans chaque scène.</CardDescription>
                </CardHeader>
                <CardContent>
                  {characterPreview ? (
                    <div className="relative group rounded-xl overflow-hidden border border-primary/30 aspect-square">
                      <img src={characterPreview} alt="Personnage" className="w-full h-full object-cover" />
                      <button
                        onClick={removeFile}
                        className="absolute top-2 right-2 bg-background/80 rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                        data-testid="button-remove-character"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div className="absolute bottom-0 left-0 right-0 bg-background/70 text-xs text-center py-1 font-mono truncate px-2">
                        {characterFile?.name}
                      </div>
                    </div>
                  ) : (
                    <label
                      className="relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border/50 bg-muted/10 hover:bg-muted/20 hover:border-primary/50 transition-all text-center p-10 cursor-pointer aspect-square"
                      data-testid="upload-character"
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        disabled={isSubmitting}
                      />
                      <div className="space-y-3 pointer-events-none">
                        <div className="w-14 h-14 rounded-full bg-background border border-border/50 flex items-center justify-center mx-auto">
                          <UploadCloud className="w-7 h-7 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-foreground">Cliquer ou glisser</p>
                          <p className="text-sm text-muted-foreground mt-1">JPEG, PNG — max 20 Mo</p>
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
              className="w-full text-lg h-14 tracking-wide font-medium bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleSubmit}
              disabled={isSubmitting || !lyrics.trim() || !characterFile}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Démarrage...
                </>
              ) : (
                <>
                  Générer 20 scènes
                  <ChevronRight className="ml-2 h-5 w-5" />
                </>
              )}
            </Button>
          </div>
        )}

        {/* STEP 2 — Processing (prompts being generated) */}
        {job && job.status === "processing_prompts" && (
          <div className="flex flex-col items-center justify-center py-32 space-y-6 text-center animate-in fade-in duration-1000">
            <div className="relative">
              <div className="absolute inset-0 bg-primary/20 blur-xl rounded-full" />
              <Loader2 className="w-16 h-16 animate-spin text-primary relative z-10" />
            </div>
            <div className="space-y-2">
              <h3 className="text-2xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Analyse du texte</h3>
              <p className="text-muted-foreground max-w-md mx-auto">
                L'IA découpe ton texte en 20 scènes et génère les prompts visuels et d'animation.
              </p>
              <p className="text-xs text-muted-foreground/60 mt-4">Cette page peut être fermée — la génération continue en arrière-plan.</p>
            </div>
          </div>
        )}

        {/* STEP 3 — Generating images */}
        {job && job.status === "generating_images" && (
          <div className="max-w-3xl mx-auto py-24 space-y-12 animate-in fade-in duration-700">
            <div className="text-center space-y-4">
              <h2 className="text-3xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Génération des images</h2>
              <p className="text-muted-foreground text-lg">
                Ton personnage est intégré dans chaque scène. Environ 3-5 min.
              </p>
              <p className="text-xs text-muted-foreground/60">Cette page peut être fermée — la génération continue en arrière-plan.</p>
            </div>

            <div className="space-y-6 bg-card/40 p-8 rounded-2xl border border-border/50">
              <div className="flex justify-between items-end">
                <div className="space-y-1">
                  <div className="text-sm font-mono text-primary font-medium">RENDU EN COURS</div>
                  <div className="text-4xl font-bold" style={{ fontFamily: "var(--font-display)" }}>
                    {job.progress} <span className="text-muted-foreground text-2xl">/ {job.total}</span>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground font-mono">
                  {Math.round((job.progress / job.total) * 100)}% COMPLET
                </div>
              </div>
              <Progress value={(job.progress / job.total) * 100} className="h-3 rounded-full bg-muted/50" />
            </div>

            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: 20 }).map((_, i) => (
                <div
                  key={i}
                  className={`aspect-square rounded-md border transition-all duration-500 ${
                    i < job.progress
                      ? "bg-primary/20 border-primary/50"
                      : i === job.progress
                      ? "bg-muted border-primary animate-pulse"
                      : "bg-muted/10 border-border/30"
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* STEP 4 — Done */}
        {isDone && job && (
          <div className="max-w-2xl mx-auto pt-24 text-center space-y-10 animate-in fade-in zoom-in-95 duration-700">
            <div className="w-24 h-24 rounded-full bg-primary/10 flex items-center justify-center mx-auto border border-primary/30">
              <Film className="w-12 h-12 text-primary" />
            </div>
            <div className="space-y-4">
              <h2 className="text-4xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Rendu terminé</h2>
              <p className="text-muted-foreground text-lg">
                20 scènes générées. Le ZIP contient tes images en ordre et les prompts d'animation prêts à utiliser.
              </p>
            </div>

            <Card className="bg-card/40 border-border/40 text-left">
              <CardContent className="p-6 space-y-3 font-mono text-sm">
                <div className="flex justify-between border-b border-border/30 pb-2">
                  <span className="flex items-center gap-2"><ImageIcon className="w-4 h-4 text-primary" /> scene_01.jpg … scene_20.jpg</span>
                  <span className="text-muted-foreground">20 fichiers</span>
                </div>
                <div className="flex justify-between">
                  <span className="flex items-center gap-2"><Video className="w-4 h-4 text-primary" /> animation_prompts.txt</span>
                  <span className="text-muted-foreground">20 blocs</span>
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-col sm:flex-row gap-4">
              <Button
                data-testid="button-download"
                size="lg"
                className="flex-1 h-14 text-lg font-medium tracking-wide bg-primary text-primary-foreground hover:bg-primary/90"
                asChild
              >
                <a href={`/api/jobs/${job.id}/download`} download>
                  <Download className="mr-2 h-5 w-5" />
                  Télécharger le ZIP
                </a>
              </Button>
              <Button
                data-testid="button-start-over"
                variant="outline"
                size="lg"
                className="flex-1 h-14"
                onClick={startOver}
              >
                Nouvelle création
              </Button>
            </div>
          </div>
        )}

        {/* Error */}
        {isError && job && (
          <div className="max-w-md mx-auto pt-32 text-center space-y-6">
            <AlertCircle className="w-16 h-16 text-destructive mx-auto" />
            <h2 className="text-2xl font-bold text-destructive" style={{ fontFamily: "var(--font-display)" }}>Échec de la génération</h2>
            <p className="text-muted-foreground">{job.errorMessage || "Une erreur inattendue s'est produite."}</p>
            <Button variant="outline" onClick={startOver}>Recommencer</Button>
          </div>
        )}

      </main>
    </div>
  );
}
