import { useState, useEffect, useRef } from "react";
import { useCreateJob, useGetJob, getGetJobQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { Loader2, UploadCloud, Film, Download, ChevronRight, AlertCircle, FileText, Image as ImageIcon, Video } from "lucide-react";

export default function Home() {
  const [jobId, setJobId] = useState<string | null>(null);
  const [isReviewingScenes, setIsReviewingScenes] = useState(false);
  const [lyrics, setLyrics] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const createJob = useCreateJob();
  
  const { data: job, isLoading: isLoadingJob } = useGetJob(jobId || "", {
    query: {
      enabled: !!jobId,
      queryKey: getGetJobQueryKey(jobId || ""),
    }
  });

  // Polling logic
  useEffect(() => {
    if (!jobId || !job) return;

    let intervalId: NodeJS.Timeout;
    if (job.status === "processing_prompts" || job.status === "generating_images") {
      intervalId = setInterval(() => {
        queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(jobId) });
      }, 2000);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [jobId, job?.status, queryClient]);

  const handleGenerate = () => {
    if (!lyrics.trim()) {
      toast({
        title: "Lyrics required",
        description: "Please enter some text or lyrics to generate a storyboard.",
        variant: "destructive",
      });
      return;
    }

    createJob.mutate(
      { data: { lyrics } },
      {
        onSuccess: (data) => {
          setJobId(data.id);
          setIsReviewingScenes(true);
        },
        onError: () => {
          toast({
            title: "Failed to start",
            description: "There was an error creating the job. Please try again.",
            variant: "destructive",
          });
        }
      }
    );
  };

  const handleCharacterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!jobId || !e.target.files || e.target.files.length === 0) return;
    
    const file = e.target.files[0];
    const formData = new FormData();
    formData.append("character", file);

    try {
      const response = await fetch(`/api/jobs/${jobId}/generate`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error("Failed to upload character");
      }

      toast({
        title: "Character uploaded",
        description: "Starting image generation...",
      });
      
      setIsReviewingScenes(false);
      queryClient.invalidateQueries({ queryKey: getGetJobQueryKey(jobId) });
    } catch (error) {
      toast({
        title: "Upload failed",
        description: "Could not upload character image.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary selection:text-primary-foreground font-sans">
      <header className="border-b border-border/50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 text-primary">
            <Film className="h-6 w-6" />
            <h1 className="text-xl font-bold tracking-tighter" style={{ fontFamily: "var(--font-display)" }}>
              STORYBOARD<span className="text-foreground">GEN</span>
            </h1>
          </div>
          {job && (
            <div className="text-sm font-mono text-muted-foreground flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              JOB_{job.id.substring(0, 8)}
            </div>
          )}
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-5xl">
        {!jobId && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="space-y-2 text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-4xl font-bold tracking-tight md:text-5xl" style={{ fontFamily: "var(--font-display)" }}>
                From Lyrics to Lens.
              </h2>
              <p className="text-muted-foreground text-lg">
                Paste your lyrics. We generate 20 cinematic scenes, complete with prompts and generated visuals. A director's darkroom for the modern creator.
              </p>
            </div>

            <Card className="border-border/50 bg-card/50 backdrop-blur-xl shadow-2xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl">
                  <FileText className="w-5 h-5 text-primary" />
                  Script / Lyrics
                </CardTitle>
                <CardDescription>Paste the text you want to adapt into a storyboard.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <Textarea
                  placeholder="Fade in. The city sleeps, but the neon lights are burning..."
                  className="min-h-[300px] resize-none font-mono text-sm leading-relaxed bg-background/50 border-border/50 focus-visible:ring-primary/50"
                  value={lyrics}
                  onChange={(e) => setLyrics(e.target.value)}
                  disabled={createJob.isPending}
                />
                <Button 
                  size="lg" 
                  className="w-full text-lg h-14 tracking-wide font-medium bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={handleGenerate}
                  disabled={createJob.isPending || !lyrics.trim()}
                >
                  {createJob.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Initializing Job...
                    </>
                  ) : (
                    <>
                      Generate Scenes
                      <ChevronRight className="ml-2 h-5 w-5" />
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {job && job.status === "processing_prompts" && (
          <div className="flex flex-col items-center justify-center py-32 space-y-6 text-center animate-in fade-in duration-1000">
            <div className="relative">
              <div className="absolute inset-0 bg-primary/20 blur-xl rounded-full" />
              <Loader2 className="w-16 h-16 animate-spin text-primary relative z-10" />
            </div>
            <div className="space-y-2">
              <h3 className="text-2xl font-bold font-display tracking-tight">Analyzing Text</h3>
              <p className="text-muted-foreground max-w-md mx-auto">
                Breaking down lyrics into 20 cinematic beats. Generating image and animation prompts for each frame.
              </p>
            </div>
          </div>
        )}

        {job && job.status === "ready_for_character" && isReviewingScenes && (
          <div className="space-y-8 animate-in fade-in duration-700">
            <div className="flex items-center justify-between border-b border-border/50 pb-6">
              <div>
                <h2 className="text-3xl font-bold font-display tracking-tight">Scene Breakdown</h2>
                <p className="text-muted-foreground mt-1">Review the AI-generated shot list before committing a character.</p>
              </div>
              <Button 
                size="lg"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={() => setIsReviewingScenes(false)}
              >
                Approve & Add Character
                <ChevronRight className="ml-2 w-5 h-5" />
              </Button>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              {job.scenes?.map((scene) => (
                <Card key={scene.index} className="bg-card/30 border-border/40 overflow-hidden flex flex-col group hover:border-primary/30 transition-colors">
                  <div className="bg-muted/30 px-4 py-2 flex items-center justify-between border-b border-border/40">
                    <span className="font-mono text-sm font-semibold text-muted-foreground">SCENE_{scene.index.toString().padStart(2, '0')}</span>
                  </div>
                  <CardContent className="p-6 space-y-6 flex-1">
                    <div className="space-y-2">
                      <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" /> Source Text
                      </Label>
                      <p className="text-sm border-l-2 border-primary/50 pl-3 italic text-foreground/90">"{scene.text}"</p>
                    </div>
                    <div className="space-y-4 pt-2">
                      <div className="space-y-2">
                        <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5" /> Visual Prompt
                        </Label>
                        <p className="text-sm font-mono leading-relaxed text-foreground/80 bg-background/50 p-3 rounded-md border border-border/30">
                          {scene.imagePrompt}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <Video className="w-3.5 h-3.5" /> Motion Directive
                        </Label>
                        <p className="text-sm font-mono leading-relaxed text-foreground/80 bg-background/50 p-3 rounded-md border border-border/30">
                          {scene.animationPrompt}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            
            <div className="flex justify-end pt-4 pb-12">
              <Button 
                size="lg"
                className="bg-primary text-primary-foreground hover:bg-primary/90 w-full md:w-auto"
                onClick={() => setIsReviewingScenes(false)}
              >
                Approve All & Continue
                <ChevronRight className="ml-2 w-5 h-5" />
              </Button>
            </div>
          </div>
        )}

        {job && job.status === "ready_for_character" && !isReviewingScenes && (
          <div className="max-w-2xl mx-auto pt-12 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <Button variant="ghost" className="mb-6 -ml-4 text-muted-foreground" onClick={() => setIsReviewingScenes(true)}>
              ← Back to Scene Breakdown
            </Button>
            <Card className="border-primary/20 shadow-[0_0_50px_-12px_rgba(255,165,0,0.15)]">
              <CardHeader className="text-center pb-8">
                <CardTitle className="text-3xl font-display">Cast Your Lead</CardTitle>
                <CardDescription className="text-base mt-2">
                  Upload a reference image of your character. This will anchor the visual identity across all 20 scenes.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="relative group rounded-xl border-2 border-dashed border-border/50 bg-muted/10 hover:bg-muted/20 transition-all hover:border-primary/50 text-center p-16 cursor-pointer overflow-hidden">
                  <Input 
                    type="file" 
                    accept="image/*"
                    onChange={handleCharacterUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  <div className="space-y-4 relative z-0 pointer-events-none">
                    <div className="w-16 h-16 rounded-full bg-background border border-border/50 flex items-center justify-center mx-auto group-hover:scale-110 transition-transform duration-300">
                      <UploadCloud className="w-8 h-8 text-primary" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-lg font-medium text-foreground">Click or drag image to upload</p>
                      <p className="text-sm text-muted-foreground">JPEG, PNG up to 10MB</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {job && job.status === "generating_images" && (
          <div className="max-w-3xl mx-auto py-24 space-y-12 animate-in fade-in duration-700">
            <div className="text-center space-y-4">
              <h2 className="text-3xl font-bold font-display tracking-tight">Rendering Frames</h2>
              <p className="text-muted-foreground text-lg">
                Applying character identity to scenes. This process takes a few minutes.
              </p>
            </div>

            <div className="space-y-6 bg-card/40 p-8 rounded-2xl border border-border/50">
              <div className="flex justify-between items-end">
                <div className="space-y-1">
                  <div className="text-sm font-mono text-primary font-medium">RENDERING IN PROGRESS</div>
                  <div className="text-4xl font-display font-bold">{job.progress} <span className="text-muted-foreground text-2xl">/ {job.total}</span></div>
                </div>
                <div className="text-sm text-muted-foreground font-mono">
                  {Math.round((job.progress / job.total) * 100)}% COMPLETE
                </div>
              </div>
              <Progress value={(job.progress / job.total) * 100} className="h-3 rounded-full bg-muted/50" />
            </div>

            <div className="grid grid-cols-5 gap-2 opacity-60">
              {Array.from({ length: 20 }).map((_, i) => (
                <div 
                  key={i} 
                  className={`aspect-square rounded-md border ${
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

        {job && job.status === "done" && (
          <div className="max-w-2xl mx-auto pt-24 text-center space-y-10 animate-in fade-in zoom-in-95 duration-700">
            <div className="w-24 h-24 rounded-full bg-primary/10 flex items-center justify-center mx-auto border border-primary/30">
              <Film className="w-12 h-12 text-primary" />
            </div>
            <div className="space-y-4">
              <h2 className="text-4xl font-bold font-display tracking-tight">Render Complete</h2>
              <p className="text-muted-foreground text-lg">
                Your 20 storyboard frames and prompts are ready. Download the complete package to review the assets or import them into your editing suite.
              </p>
            </div>

            <Card className="bg-card/40 border-border/40 text-left">
              <CardContent className="p-6">
                <h4 className="font-medium mb-4 flex items-center gap-2 text-muted-foreground">
                  <FileText className="w-4 h-4" /> Package Contents
                </h4>
                <ul className="space-y-3 font-mono text-sm">
                  <li className="flex justify-between border-b border-border/30 pb-2">
                    <span className="text-foreground/80">storyboard_data.json</span>
                    <span className="text-muted-foreground">1 file</span>
                  </li>
                  <li className="flex justify-between border-b border-border/30 pb-2">
                    <span className="text-foreground/80">generated_frames/</span>
                    <span className="text-muted-foreground">20 files (.png)</span>
                  </li>
                  <li className="flex justify-between border-b border-border/30 pb-2">
                    <span className="text-foreground/80">prompt_log.txt</span>
                    <span className="text-muted-foreground">1 file</span>
                  </li>
                </ul>
              </CardContent>
            </Card>

            <Button 
              size="lg" 
              className="w-full md:w-auto px-12 h-14 text-lg font-medium tracking-wide bg-primary text-primary-foreground hover:bg-primary/90 hover:scale-105 transition-all"
              asChild
            >
              <a href={`/api/jobs/${job.id}/download`} download>
                <Download className="mr-2 h-5 w-5" />
                Download Assets (ZIP)
              </a>
            </Button>
          </div>
        )}

        {job && job.status === "error" && (
          <div className="max-w-md mx-auto pt-32 text-center space-y-6">
            <AlertCircle className="w-16 h-16 text-destructive mx-auto" />
            <h2 className="text-2xl font-bold text-destructive font-display">Generation Failed</h2>
            <p className="text-muted-foreground">
              {job.errorMessage || "An unexpected error occurred during the process."}
            </p>
            <Button variant="outline" onClick={() => setJobId(null)}>
              Start Over
            </Button>
          </div>
        )}

      </main>
    </div>
  );
}
