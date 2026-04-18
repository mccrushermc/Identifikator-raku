import React, { useState, useRef } from 'react';
import { Camera, Upload, RefreshCw, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { ai, CRAYFISH_VOTE_PROMPT, IDENTIFY_CRAYFISH_PROMPT, crayfishResponseSchema } from '../lib/gemini';
import { ThinkingLevel } from '@google/genai';

interface IdentificationResult {
  text: string;
  image: string;
  consensusInfo?: {
    votes: number;
    total: number;
    agreement: number;
  };
}

export default function CrayfishIdentifier() {
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [result, setResult] = useState<IdentificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImage(reader.result as string);
        setResult(null);
        setError(null);
        setProgress(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const identifyCrayfish = async () => {
    if (!image) return;

    setLoading(true);
    setError(null);
    setProgress({ current: 0, total: 5 });
    
    try {
      const base64Data = image.split(',')[1];
      const VOTE_COUNT = 5;

      // Phase 1: Parallel Voting
      const votePromises = Array.from({ length: VOTE_COUNT }).map(async (_, i) => {
        try {
          const response = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: [
              {
                parts: [
                  { text: CRAYFISH_VOTE_PROMPT },
                  { inlineData: { data: base64Data, mimeType: "image/jpeg" } },
                ],
              },
            ],
            config: {
              responseMimeType: "application/json",
              responseSchema: crayfishResponseSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
            }
          });
          
          setProgress(prev => prev ? { ...prev, current: prev.current + 1 } : null);
          return JSON.parse(response.text);
        } catch (e) {
          console.error(`Hlasování ${i+1} selhalo:`, e);
          return null;
        }
      });

      const votes = (await Promise.all(votePromises)).filter(v => v && v.speciesFound);

      if (votes.length === 0) {
        throw new Error("AI na obrázku nerozpoznala žádného raka.");
      }

      // Count votes for scientific names
      const voteCounts: Record<string, { count: number; common: string }> = {};
      votes.forEach(v => {
        const key = v.scientificName;
        if (!voteCounts[key]) {
          voteCounts[key] = { count: 0, common: v.commonName };
        }
        voteCounts[key].count++;
      });

      // Find winner
      const winnerKey = Object.keys(voteCounts).reduce((a, b) => voteCounts[a].count >= voteCounts[b].count ? a : b);
      const winner = voteCounts[winnerKey];
      const consensus = {
        votes: winner.count,
        total: VOTE_COUNT,
        agreement: Math.round((winner.count / VOTE_COUNT) * 100)
      };

      // Phase 2: Final detailed analysis for the winner (streamed)
      setResult({ text: '', image: image, consensusInfo: consensus });
      const detailedResponse = await ai.models.generateContentStream({
        model: "gemini-3-flash-preview",
        contents: [
          {
            parts: [
              { text: IDENTIFY_CRAYFISH_PROMPT.replace('{species}', `${winner.common} (${winnerKey})`) },
              { inlineData: { data: base64Data, mimeType: "image/jpeg" } },
            ],
          },
        ],
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
      });

      let accumulatedText = '';
      for await (const chunk of detailedResponse) {
        accumulatedText += chunk.text || '';
        setResult(prev => prev ? { ...prev, text: accumulatedText } : null);
      }

    } catch (err: any) {
      console.error(err);
      setError(err.message || "Během analýzy došlo k chybě. Zkuste to prosím znovu.");
      setResult(null);
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  const reset = () => {
    setImage(null);
    setResult(null);
    setError(null);
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* Top Bar */}
      <header className="h-[72px] bg-card border-b border-border px-8 flex items-center justify-between shadow-sm sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-primary rounded-lg flex items-center justify-center text-white font-bold text-xl">A</div>
          <div className="text-[22px] font-bold text-primary tracking-tight">AstacID</div>
        </div>
        <nav className="hidden md:flex gap-6">
          <a href="#" className="text-sm font-medium text-primary">Identifikace</a>
          <a href="#" className="text-sm font-medium text-text-muted hover:text-primary transition-colors">Atlas druhů</a>
          <a href="#" className="text-sm font-medium text-text-muted hover:text-primary transition-colors">Moje nálezy</a>
          <a href="#" className="text-sm font-medium text-text-muted hover:text-primary transition-colors">O projektu</a>
        </nav>
        <div>
          <button className="px-4 py-2 bg-secondary-bg text-slate-300 rounded-lg font-medium text-sm hover:bg-slate-600 transition-colors">
            Přihlásit se
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto md:grid md:grid-cols-[1fr_340px] gap-6 p-6 overflow-hidden box-border">
        {/* Analysis Area */}
        <section className="bg-card rounded-2xl border border-border flex flex-col overflow-hidden shadow-xl shadow-black/20">
          {!image ? (
            <div className="flex-1 p-6 md:p-12 flex flex-col items-center justify-center text-center">
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="w-full max-w-xl aspect-video border-2 border-dashed border-slate-700 rounded-xl bg-slate-900/50 flex flex-col items-center justify-center gap-4 cursor-pointer hover:border-primary transition-all group"
              >
                <div className="opacity-20 group-hover:opacity-100 transition-opacity">
                  <Upload className="w-12 h-12 text-primary" />
                </div>
                <div>
                  <p className="font-medium text-slate-200 text-lg">Klikněte pro nahrání fotografie</p>
                  <p className="text-sm text-text-muted mt-2">nebo přetáhněte soubor (JPG, PNG)</p>
                </div>
              </div>
              
              <div className="mt-10">
                <button 
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-8 py-4 bg-primary text-primary-foreground rounded-xl font-bold shadow-xl shadow-primary/20 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center gap-3"
                >
                  <Camera className="w-6 h-6" />
                  Vyfotit raka mobilem
                </button>
              </div>

              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleImageUpload} />
            </div>
          ) : (
            <div className="flex flex-col h-full bg-card">
              <div className="flex-1 relative p-6 bg-slate-900/50 m-6 rounded-xl border-2 border-dashed border-slate-700 overflow-hidden shadow-inner">
                <img src={image} alt="Preview" className="w-full h-full object-contain rounded-lg" referrerPolicy="no-referrer" />
                {!loading && !result && (
                  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-slate-800/90 backdrop-blur px-6 py-3 rounded-full shadow-2xl font-semibold text-primary flex items-center gap-2 border border-border">
                    <CheckCircle2 className="w-5 h-5" />
                    Fotografie nahrána
                  </div>
                )}
              </div>

              <div className="p-6 pt-0 flex gap-4">
                {!result && !loading && (
                  <>
                    <button 
                      onClick={identifyCrayfish}
                      className="flex-1 bg-primary text-primary-foreground py-3 rounded-lg font-bold shadow-lg shadow-primary/10 hover:brightness-110 transition-all"
                    >
                      Spustit analýzu AI
                    </button>
                    <button 
                      onClick={reset}
                      className="px-6 py-3 bg-slate-700 text-slate-200 rounded-lg font-semibold hover:bg-slate-600 transition-colors"
                    >
                      Nová fotka
                    </button>
                  </>
                )}
              </div>

              {loading && (
                <div className="p-12 flex flex-col items-center gap-4">
                  <RefreshCw className="w-10 h-10 text-primary animate-spin" />
                  <div className="text-center">
                    <p className="text-primary font-bold">Probíhá vícenásobná analýza...</p>
                    {progress && (
                      <div className="mt-4 flex flex-col items-center">
                        <div className="w-48 h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-primary transition-all duration-300"
                            style={{ width: `${(progress.current / progress.total) * 100}%` }}
                          />
                        </div>
                        <p className="text-xs text-text-muted mt-2">
                          Hlasování AI: {progress.current} z {progress.total} dokončeno
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <div className="mx-6 mb-6 p-4 bg-red-950/30 border border-red-900/50 rounded-xl text-red-200 text-sm flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 flex-shrink-0 text-red-500" />
                  <p>{error}</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Results Panel */}
        <aside className="space-y-5 mt-6 md:mt-0 overflow-y-auto">
          <AnimatePresence>
            {result ? (
              <motion.div 
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="space-y-5"
              >
                <div className="bg-card border border-border rounded-2xl p-6 shadow-xl">
                  {/* Result Header */}
                  {result.consensusInfo && (
                    <div className="mb-4 flex items-center justify-between border-b border-border pb-4">
                      <div className="flex gap-2">
                        {(result.text.toLowerCase().includes('invaz') || result.text.toLowerCase().includes('nepůvod')) && (
                          <span className="inline-block px-3 py-1 bg-red-950 text-red-400 border border-red-900 rounded text-[10px] font-bold uppercase tracking-wider">
                            Invazní
                          </span>
                        )}
                        {result.text.toLowerCase().includes('původní') && !result.text.toLowerCase().includes('nepůvod') && (
                          <span className="inline-block px-3 py-1 bg-emerald-950 text-emerald-400 border border-emerald-900 rounded text-[10px] font-bold uppercase tracking-wider">
                            Původní
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-bold text-text-muted uppercase tracking-widest leading-none mb-1">Shoda AI</div>
                        <div className="text-sm font-bold text-primary">{result.consensusInfo.agreement}%</div>
                      </div>
                    </div>
                  )}
                  <div className="markdown-body results-markdown overflow-hidden">
                    <Markdown>{result.text}</Markdown>
                  </div>
                </div>

                <div className="bg-amber-950/20 border border-amber-900/30 rounded-xl p-5 text-amber-200/80 text-xs leading-relaxed flex items-start gap-3">
                  <Info className="w-5 h-5 flex-shrink-0 text-amber-500" />
                  <div>
                    <strong className="text-amber-400 block mb-1">Důležité upozornění</strong>
                    Identifikace je orientační. Podezřelé nálezy invazivních druhů hlašte AOPK (např. přes aplikaci Raci v ČR).
                  </div>
                </div>

                <button 
                  onClick={reset}
                  className="w-full py-3 bg-slate-800 text-slate-300 rounded-lg font-semibold hover:bg-slate-700 transition-colors border border-slate-700/50"
                >
                  Zkusit jinou fotku
                </button>
              </motion.div>
            ) : (
              <div className="bg-card border border-border rounded-2xl p-10 shadow-xl flex flex-col items-center justify-center text-center space-y-4 h-[300px]">
                <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center text-slate-600 shadow-inner">
                  <Info className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-200">Čekám na analýzu</h3>
                  <p className="text-xs text-text-muted max-w-[200px] mt-1 italic">Po spuštění vícenásobného hlasování se zde zobrazí konsenzus AI.</p>
                </div>
              </div>
            )}
          </AnimatePresence>
        </aside>
      </main>
    </div>
  );
}
