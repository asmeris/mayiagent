"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Float, Html, OrbitControls, Sparkles } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { campaignBriefMarkdown } from "@/lib/director/brief";
import { isCollectionDirection, type CollectionDirection, type DirectionResponse } from "@/lib/director/types";
import type { CollectionHistoryDetail, CollectionHistoryItem, CollectionHistoryResponse } from "@/lib/history/types";
import {
  isEvidenceImportSummary,
  MAX_CSV_BYTES,
  parseEvidenceCsv,
  type EvidenceImportSummary,
  type EvidenceProductSummary,
} from "@/lib/import/csv";
import { isProductMarketResponse, type ProductMarketResponse } from "@/lib/products/market-types";
import {
  buildRunwayLineup,
  formatCount,
  formatMoney,
  formatRankingValue,
  rankingFor,
  seasonTitle,
  POSE_SECONDS,
  WALK_SECONDS,
  type RunwayEntry,
} from "@/lib/runway/show";
import { ProductModel } from "./runway-models";
import { MarketMapScene } from "./market-map";
import { ArrowIcon, DownloadIcon, GlobeIcon, HelpIcon, PauseIcon, PlayIcon, ShieldIcon, SparkIcon, UploadIcon, WarningIcon } from "./icons";

const STORAGE_KEY = "mayiagent.business-evidence.v1";
const DIRECTION_STORAGE_KEY = "mayiagent.collection-direction.v1";
const START_Z = -13;
const FRONT_Z = 4.6;

type Phase = "walk" | "pose" | "finale";
type Speed = 1 | 1.5 | 2;

interface Burst {
  key: number;
  scale: number;
  colors: string[];
  origin: [number, number, number];
}

const MEDAL_COLORS = { gold: "#ffd76a", silver: "#dfe6ea", bronze: "#e8a577" } as const;

function easeOutCubic(value: number): number {
  return 1 - Math.pow(1 - value, 3);
}

function humanizeSource(value: string): string {
  return value.split("_").map((part) => {
    if (part.toLowerCase() === "tiktok") return "TikTok";
    if (part.toLowerCase() === "csv") return "CSV";
    return `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`;
  }).join(" ");
}

export function RunwayShow() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [summary, setSummary] = useState<EvidenceImportSummary | null>(null);
  const [direction, setDirection] = useState<CollectionDirection | null>(null);
  const [directorWarning, setDirectorWarning] = useState("");
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [recentCollections, setRecentCollections] = useState<CollectionHistoryItem[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [cacheHit, setCacheHit] = useState(false);

  const refreshHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/collections", { cache: "no-store" });
      const data = await response.json() as CollectionHistoryResponse & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Local history is unavailable.");
      setRecentCollections(data.collections);
      setHistoryError("");
    } catch (caught) {
      setHistoryError(caught instanceof Error ? caught.message : "Local history is unavailable.");
    }
  }, []);

  const directCollection = useCallback(async (nextSummary: EvidenceImportSummary) => {
    const response = await fetch("/api/director", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ summary: nextSummary }),
    });
    const data = await response.json() as DirectionResponse & { error?: string };
    if (!response.ok) throw new Error(data.error ?? "The collection director could not finish.");
    if (!isCollectionDirection(data.direction)) throw new Error("The collection director returned an invalid plan.");
    setDirection(data.direction);
    setDirectorWarning([data.warning, data.historyWarning].filter(Boolean).join(" "));
    setCacheHit(Boolean(data.cached));
    try {
      window.localStorage.setItem(DIRECTION_STORAGE_KEY, JSON.stringify(data.direction));
    } catch {
      // The generated plan still works for this session.
    }
    await refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    const historyTimer = window.setTimeout(() => void refreshHistory(), 0);
    return () => window.clearTimeout(historyTimer);
  }, [refreshHistory]);

  useEffect(() => {
    let restoreTimer: number | undefined;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const parsed: unknown = JSON.parse(saved);
      if (isEvidenceImportSummary(parsed) && parsed.products.length > 0) {
        const savedDirection = window.localStorage.getItem(DIRECTION_STORAGE_KEY);
        const parsedDirection: unknown = savedDirection ? JSON.parse(savedDirection) : null;
        restoreTimer = window.setTimeout(() => {
          setSummary(parsed);
          if (isCollectionDirection(parsedDirection) && parsedDirection.sourceImportedAt === parsed.importedAt) {
            setDirection(parsedDirection);
            setCacheHit(true);
          } else {
            setProcessing(true);
            void directCollection(parsed).catch((caught) => {
              setError(caught instanceof Error ? caught.message : "The collection director could not finish.");
            }).finally(() => setProcessing(false));
          }
        }, 0);
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(DIRECTION_STORAGE_KEY);
    }
    return () => {
      if (restoreTimer !== undefined) window.clearTimeout(restoreTimer);
    };
  }, [directCollection]);

  async function importText(csv: string, fileName: string) {
    const nextSummary = parseEvidenceCsv(csv, fileName);
    if (nextSummary.products.length === 0) throw new Error("This CSV has no products to show.");
    setSummary(nextSummary);
    setDirection(null);
    setDirectorWarning("");
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSummary));
      window.localStorage.removeItem(DIRECTION_STORAGE_KEY);
    } catch {
      // The show still works; the summary simply is not kept after a reload.
    }
    await directCollection(nextSummary);
  }

  async function importFile(file: File) {
    setError("");
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Choose a CSV file ending in .csv.");
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setError("This CSV is larger than 5 MB. Export a smaller date range and try again.");
      return;
    }
    setProcessing(true);
    try {
      await importText(await file.text(), file.name);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "MayIAgent could not read that CSV.");
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function loadDemo() {
    setError("");
    setProcessing(true);
    try {
      const response = await fetch("/samples/product-performance-demo.csv");
      if (!response.ok) throw new Error("The demo collection could not be loaded.");
      await importText(await response.text(), "product-performance-demo.csv");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The demo collection could not be loaded.");
    } finally {
      setProcessing(false);
    }
  }

  async function openSavedCollection(id: string) {
    setError("");
    setProcessing(true);
    try {
      const response = await fetch(`/api/collections/${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await response.json() as CollectionHistoryDetail & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "That saved collection could not be opened.");
      if (!isEvidenceImportSummary(data.summary) || !isCollectionDirection(data.direction)) {
        throw new Error("That saved collection is incomplete.");
      }
      setSummary(data.summary);
      setDirection(data.direction);
      setDirectorWarning(data.warning ?? "");
      setCacheHit(true);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data.summary));
        window.localStorage.setItem(DIRECTION_STORAGE_KEY, JSON.stringify(data.direction));
      } catch {
        // SQLite remains the durable local copy.
      }
      await refreshHistory();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That saved collection could not be opened.");
    } finally {
      setProcessing(false);
    }
  }

  async function forgetSavedCollection(id: string) {
    setError("");
    try {
      const response = await fetch(`/api/collections/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        const data = await response.json() as { error?: string };
        throw new Error(data.error ?? "That saved collection could not be forgotten.");
      }
      await refreshHistory();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That saved collection could not be forgotten.");
    }
  }

  function resetCollection() {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(DIRECTION_STORAGE_KEY);
    setSummary(null);
    setDirection(null);
    setDirectorWarning("");
    setCacheHit(false);
    setError("");
  }

  if (summary && direction) return <RunwayStage summary={summary} direction={direction} directorWarning={directorWarning} cacheHit={cacheHit} onReset={resetCollection} />;

  return (
    <main className="runway-page runway-page--gate">
      <div className="runway-gate">
        <p className="kicker"><SparkIcon /> MayI / Runway</p>
        <h1>Turn product data into a campaign.</h1>
        <p className="runway-gate__lede">
          Upload a performance CSV. GPT-5.6 finds the star, the hidden gem, and the product that needs a rescue—then directs the collection and writes the next campaign move.
        </p>
        <div
          className={`import-dropzone runway-gate__dropzone ${dragging ? "import-dropzone--active" : ""}`}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={(event) => { event.preventDefault(); if (event.currentTarget === event.target) setDragging(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const [file] = [...event.dataTransfer.files];
            if (file) void importFile(file);
          }}
        >
          <span className="import-dropzone__icon"><UploadIcon /></span>
          <div>
            <strong>{processing ? "Directing your collection…" : "Drag and drop a product CSV"}</strong>
            <p>Product-level views, clicks, orders, sales, and daily periods work best. Private customer columns are discarded.</p>
          </div>
          <input
            ref={inputRef}
            id="runway-csv"
            type="file"
            accept=".csv,text/csv"
            disabled={processing}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
            }}
          />
          <label htmlFor="runway-csv">{processing ? "Importing…" : "Choose CSV"}</label>
        </div>
        <div className="runway-gate__divider"><span>or</span></div>
        <button type="button" className="runway-gate__demo" onClick={() => void loadDemo()} disabled={processing}>
          <SparkIcon /> Watch the demo collection
        </button>
        <p className="runway-gate__privacy"><ShieldIcon /> Your raw file stays in this browser. The privacy-filtered product summary is saved to local SQLite and sent to your authenticated Codex CLI—no API key required.</p>
        {recentCollections.length > 0 && (
          <section className="runway-history" aria-labelledby="recent-collections-title">
            <div className="runway-history__head">
              <div><strong id="recent-collections-title">Saved on this machine</strong><span>Reopen without running GPT again</span></div>
              <small>SQLite · normalized evidence only</small>
            </div>
            {recentCollections.map((collection) => (
              <div className="runway-history__row" key={collection.id}>
                <button type="button" className="runway-history__open" onClick={() => void openSavedCollection(collection.id)} disabled={processing}>
                  <strong>{collection.collectionTitle}</strong>
                  <span>{collection.productNames.join(" · ")}{collection.productCount > collection.productNames.length ? ` +${collection.productCount - collection.productNames.length}` : ""}</span>
                  <small>{collection.dateRange.start}–{collection.dateRange.end} · {collection.model}{collection.reuseCount > 0 ? ` · reused ${collection.reuseCount}×` : ""}</small>
                </button>
                <button type="button" className="runway-history__forget" onClick={() => void forgetSavedCollection(collection.id)} aria-label={`Forget ${collection.collectionTitle}`}>Forget</button>
              </div>
            ))}
          </section>
        )}
        {historyError && <p className="runway-history__error">SQLite history unavailable: {historyError}</p>}
        {error && <div className="import-message import-message--error" role="alert"><WarningIcon /><span>{error}</span></div>}
      </div>
    </main>
  );
}

function RunwayStage({ summary, direction, directorWarning, cacheHit, onReset }: { summary: EvidenceImportSummary; direction: CollectionDirection; directorWarning: string; cacheHit: boolean; onReset: () => void }) {
  const lineup = useMemo(() => buildRunwayLineup(summary), [summary]);
  const ranking = useMemo(() => rankingFor(summary), [summary]);
  const season = useMemo(() => seasonTitle(summary.dateRange), [summary]);
  const reducedMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("walk");
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<Speed>(1);
  const [autoCam, setAutoCam] = useState(!reducedMotion);
  const [burst, setBurst] = useState<Burst>({ key: 0, scale: 0, colors: [], origin: [0, 3.4, FRONT_Z] });
  const [marketProduct, setMarketProduct] = useState<EvidenceProductSummary | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const walkerRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const entry = lineup[Math.min(index, lineup.length - 1)];
  const productDirection = direction.products.find((item) => item.productId === entry.product.productId) ?? direction.products[0];
  const finale = phase === "finale";
  const trustLabel = summary.dataStatus === "synthetic"
    ? "Synthetic demo data · not verified"
    : summary.dataStatus === "mixed"
      ? "Mixed demo and owner-reported data · not verified"
      : "Owner-reported data · not independently verified";
  const directorLabel = direction.model === "deterministic-fallback"
    ? "Local evidence direction"
    : cacheHit
      ? `Reused saved direction · ${direction.model}`
      : `Directed by ${direction.model}`;
  const sourceLabel = [
    entry.product.sources.map(humanizeSource).join(", "),
    entry.product.platforms.map(humanizeSource).join(", "),
  ].filter(Boolean).join(" via ");
  const productUrl = entry.product.productUrl;

  const downloadActionPlan = useCallback(() => {
    const blob = new Blob([campaignBriefMarkdown(summary, direction)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mayiagent-action-plan.md";
    anchor.click();
    URL.revokeObjectURL(url);
  }, [summary, direction]);

  const advance = useCallback(() => {
    if (phase === "walk") {
      setPhase("pose");
      setBurst({ key: index * 2 + 1, scale: entry.confetti * 0.7, colors: [entry.accent, "#ffffff", "#ffd76a"], origin: [0, 3.4, FRONT_Z] });
    } else if (phase === "pose") {
      if (index + 1 < lineup.length) {
        setIndex(index + 1);
        setPhase("walk");
      } else {
        setPhase("finale");
        setPlaying(false);
        setAutoCam(true);
        setBurst({ key: Number.MAX_SAFE_INTEGER, scale: 1.5, colors: ["#ffd76a", "#c9f15a", "#ffffff", "#ff8ad8"], origin: [0, 4.2, FRONT_Z] });
      }
    }
  }, [phase, index, entry, lineup.length]);

  function gotoFinale() {
    setPhase("finale");
    setPlaying(false);
    setAutoCam(true);
    setBurst({ key: Number.MAX_SAFE_INTEGER, scale: 1.5, colors: ["#ffd76a", "#c9f15a", "#ffffff", "#ff8ad8"], origin: [0, 4.2, FRONT_Z] });
  }

  function gotoLook(nextIndex: number) {
    setIndex(Math.max(0, Math.min(nextIndex, lineup.length - 1)));
    setPhase("walk");
    setPlaying(false);
  }

  function selectProduct(nextIndex: number) {
    const selected = lineup[Math.max(0, Math.min(nextIndex, lineup.length - 1))];
    document.body.style.cursor = "";
    setIndex(selected.rank);
    setPhase("pose");
    setPlaying(false);
    setAutoCam(true);
    setBurst({ key: Date.now(), scale: selected.confetti * 0.55, colors: [selected.accent, "#ffffff", "#ffd76a"], origin: [0, 3.4, FRONT_Z] });
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (marketProduct) return;

      const key = event.key.toLowerCase();
      if (key === "?" || (event.code === "Slash" && event.shiftKey)) {
        event.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }
      if (key === "escape" && shortcutsOpen) {
        event.preventDefault();
        setShortcutsOpen(false);
        return;
      }
      if (shortcutsOpen) return;
      if (event.repeat && key !== "arrowleft" && key !== "arrowright") return;

      if (/^[1-9]$/.test(key)) {
        const shortcutIndex = Number(key) - 1;
        const selected = lineup[shortcutIndex];
        if (!selected) return;
        event.preventDefault();
        setIndex(shortcutIndex);
        setPhase("pose");
        setPlaying(false);
        setAutoCam(true);
        return;
      }

      if (key === "arrowleft") {
        event.preventDefault();
        setIndex(finale ? lineup.length - 1 : Math.max(0, index - 1));
        setPhase("walk");
        setPlaying(false);
        setAutoCam(true);
      } else if (key === "arrowright") {
        event.preventDefault();
        if (!finale && index + 1 >= lineup.length) {
          setPhase("finale");
          setPlaying(false);
          setAutoCam(true);
        } else {
          setIndex(finale ? 0 : Math.min(lineup.length - 1, index + 1));
          setPhase("walk");
          setPlaying(false);
          setAutoCam(true);
        }
      } else if (event.code === "Space" && !finale) {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (key === "a" || key === "end") {
        event.preventDefault();
        setPhase("finale");
        setPlaying(false);
        setAutoCam(true);
        setBurst({ key: Date.now(), scale: 1.5, colors: ["#ffd76a", "#c9f15a", "#ffffff", "#ff8ad8"], origin: [0, 4.2, FRONT_Z] });
      } else if (key === "home") {
        event.preventDefault();
        setIndex(0);
        setPhase("walk");
        setPlaying(false);
        setAutoCam(true);
      } else if (key === "f") {
        event.preventDefault();
        setAutoCam((value) => !value);
      } else if (key === "m" && !finale) {
        event.preventDefault();
        setPlaying(false);
        setMarketProduct({ ...entry.product, productUrl });
      } else if (key === "e") {
        event.preventDefault();
        downloadActionPlan();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [downloadActionPlan, entry.product, finale, index, lineup, marketProduct, productUrl, shortcutsOpen]);

  return (
    <main className={`runway-page ${marketProduct ? "runway-page--market-open" : ""}`}>
      <Canvas
        camera={{ position: [9.5, 4.6, 12.5], fov: 42, near: 0.1, far: 120 }}
        dpr={[1, 1.6]}
        gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
        fallback={<RunwayFallback lineup={lineup} />}
      >
        <color attach="background" args={["#04100a"]} />
        <fog attach="fog" args={["#04100a", 18, 46]} />
        <StageLights entry={entry} walkerRef={walkerRef} reducedMotion={reducedMotion} finale={finale} />
        <StageSet accent={entry.accent} finale={finale} hideLabels={Boolean(marketProduct || shortcutsOpen)} />
        <Crowd reducedMotion={reducedMotion} finale={finale} />
        {!finale && (
          <Walker key={entry.rank} entry={entry} productUrl={productUrl} phase={phase} reducedMotion={reducedMotion} hideLabel={Boolean(marketProduct || shortcutsOpen)} groupRef={walkerRef} onSelect={() => selectProduct(entry.rank)} />
        )}
        {finale && <Finale lineup={lineup} direction={direction} reducedMotion={reducedMotion} hideLabels={shortcutsOpen} onSelect={selectProduct} />}
        {phase === "pose" && !finale && !marketProduct && !shortcutsOpen && <FunnelHologram key={`${entry.rank}-pose`} entry={entry} reducedMotion={reducedMotion} />}
        <Confetti burst={burst} reducedMotion={reducedMotion} />
        <ShowDirector
          lookKey={entry.rank}
          phase={phase}
          playing={playing}
          speed={speed}
          autoCam={autoCam}
          walkerRef={walkerRef}
          controlsRef={controlsRef}
          onAdvance={advance}
        />
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableRotate={!finale}
          enablePan={false}
          minDistance={finale ? 10.5 : 4.5}
          maxDistance={finale ? 15 : 30}
          maxPolarAngle={1.45}
          target={[0, 1.4, 2]}
          onStart={() => setAutoCam(false)}
        />
      </Canvas>

      <div className="runway-hud">
        <div className="runway-brand">
          <p className="kicker"><SparkIcon /> MayI / Runway</p>
          <h1>{direction.collectionTitle}</h1>
          <p>{season} · {lineup.length} looks · {ranking.description}</p>
          <span className={`runway-trust runway-trust--${summary.dataStatus}`}>{trustLabel}</span>
          <span className="runway-director-label">{directorLabel}</span>
        </div>

        <div className="runway-controls" aria-label="Show controls">
          <button type="button" onClick={() => gotoLook(index - 1)} disabled={finale || index === 0} aria-label="Previous look"><ArrowIcon style={{ transform: "rotate(180deg)" }} /></button>
          <button type="button" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause the show" : "Play the show"}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
          <button type="button" onClick={() => (finale ? gotoLook(0) : gotoLook(index + 1))} disabled={!finale && index === lineup.length - 1 && phase === "pose"} aria-label="Next look"><ArrowIcon /></button>
          <button type="button" onClick={gotoFinale} disabled={finale} aria-label="Skip to the finale"><SparkIcon /></button>
          <button type="button" className="runway-controls__text" onClick={() => setSpeed((value) => (value === 1 ? 1.5 : value === 1.5 ? 2 : 1))}>{speed}×</button>
          <button type="button" className={`runway-controls__text ${autoCam ? "active" : ""}`} onClick={() => setAutoCam((value) => !value)}>Follow cam</button>
          <button
            type="button"
            className={`runway-controls__shortcut ${shortcutsOpen ? "active" : ""}`}
            onClick={() => setShortcutsOpen((open) => !open)}
            aria-label="Open keyboard help"
            aria-keyshortcuts="?"
            aria-expanded={shortcutsOpen}
            title="Keyboard help (?)"
          ><HelpIcon /><span>Help</span></button>
          <button
            type="button"
            className="runway-controls__text"
            onClick={downloadActionPlan}
            title="Download a shareable plan with product roles, evidence, campaign ideas, links, and next steps"
            aria-label="Export the collection action plan"
          ><DownloadIcon /> Export action plan</button>
          <button type="button" className="runway-controls__text" onClick={onReset}><UploadIcon /> New collection</button>
        </div>

        <div className="runway-look" aria-live="polite">
          {finale ? (
            <>
              <div className="runway-look__head"><span>Campaign finale</span><strong>{direction.finaleHeadline}</strong></div>
              {lineup.map((podiumEntry) => (
                <button type="button" className="runway-look__podium-row" key={podiumEntry.rank} onClick={() => selectProduct(podiumEntry.rank)} aria-label={`View details for ${podiumEntry.product.name}`}>
                  <i style={{ background: MEDAL_COLORS[podiumEntry.medal ?? "gold"] }} />
                  <span>{podiumEntry.product.name}</span>
                  <strong>{direction.products.find((item) => item.productId === podiumEntry.product.productId)?.role.replaceAll("-", " ") ?? "product"}</strong>
                </button>
              ))}
              <p className="runway-finale-action">{direction.finaleAction}</p>
              <button
                type="button"
                className="runway-brief-button"
                onClick={downloadActionPlan}
                title="Includes product roles, evidence, campaign ideas, links, and next steps"
              ><DownloadIcon /> Download action plan</button>
            </>
          ) : (
            <>
              <div className="runway-look__head">
                <span>Look {entry.look} / {String(lineup.length).padStart(2, "0")}</span>
                <strong className={`runway-role runway-role--${productDirection.role}`}>{productDirection.role.replaceAll("-", " ")}</strong>
              </div>
              <h2>{entry.product.name}</h2>
              <p className="runway-look__meta">
                {[entry.product.category, entry.product.platforms.join(", "), formatMoney(entry.product.metrics.grossSales / Math.max(entry.product.metrics.unitsSold, 1) || 0, entry.product.currency)].filter(Boolean).join(" · ")}
              </p>
              <div className="runway-look__funnel">
                {entry.funnel.map((step) => (
                  <div key={step.id}><span>{step.label}</span><strong>{formatCount(step.value)}</strong></div>
                ))}
              </div>
              <div className="runway-look__footer">
                <strong>{formatMoney(entry.product.metrics.grossSales, entry.product.currency)}</strong>
                <span>reported sales{entry.conversion !== null ? ` · ${(entry.conversion * 100).toFixed(1)}% click → order` : ""}</span>
              </div>
              <div className="runway-product-proof">
                <strong>{entry.rank === 0 ? "Best performer in this uploaded collection" : `Collection position #${entry.rank + 1}`}</strong>
                <p>
                  #{entry.rank + 1} of {lineup.length} by {ranking.label} ({formatRankingValue(entry.product, ranking)}) for {summary.dateRange.start}–{summary.dateRange.end}. This is not a live market-wide comparison.
                </p>
                <span><b>Uploaded data source:</b> {sourceLabel || "CSV upload"}</span>
                <button
                  type="button"
                  className="runway-market-launch"
                  onClick={() => { setPlaying(false); setMarketProduct({ ...entry.product, productUrl }); }}
                >
                  <GlobeIcon /> Explore sellers by country <ArrowIcon />
                </button>
              </div>
              <div className="runway-look__decision">
                <strong>{productDirection.headline}</strong>
                <p>{productDirection.insight}</p>
                <span><b>Campaign angle:</b> {productDirection.campaignAngle}</span>
                <span><b>Next action:</b> {productDirection.nextAction}</span>
              </div>
            </>
          )}
        </div>

        <div className="runway-dots" aria-label="Looks">
          {finale ? (
            <button type="button" className="runway-dots__all active" onClick={gotoFinale} aria-label={`Showing all ${lineup.length} products`}><SparkIcon /> All {lineup.length} products</button>
          ) : (
            <>
              {lineup.map((dotEntry, dotIndex) => (
                <button
                  type="button"
                  key={dotEntry.rank}
                  className={dotIndex === index ? "active" : ""}
                  style={{ ["--dot" as string]: dotEntry.accent }}
                  onClick={() => gotoLook(dotIndex)}
                  aria-label={`Look ${dotEntry.look}: ${dotEntry.product.name}`}
                />
              ))}
              <button type="button" className="runway-dots__finale" onClick={gotoFinale} aria-label="Show all products"><SparkIcon /></button>
            </>
          )}
        </div>

        <p className="runway-hint">{finale ? "Finale layout locked · scroll to zoom · select any product for its evidence" : "Drag to orbit · scroll to zoom · Follow cam resumes the cinematic camera"}</p>
        {directorWarning && <div className="runway-warning"><WarningIcon /> {directorWarning}</div>}
      </div>
      {shortcutsOpen && (
        <section className="runway-shortcuts" role="dialog" aria-modal="false" aria-labelledby="runway-shortcuts-title">
          <header>
            <div><span>Keyboard controls</span><h2 id="runway-shortcuts-title">Run the show without the mouse.</h2></div>
            <button type="button" onClick={() => setShortcutsOpen(false)} aria-label="Close keyboard shortcuts">Close ×</button>
          </header>
          <div>
            <p><kbd>←</kbd><kbd>→</kbd><span>Previous or next product</span></p>
            <p><kbd>1–9</kbd><span>Jump directly to a product</span></p>
            <p><kbd>Space</kbd><span>Play or pause the current look</span></p>
            <p><kbd>A</kbd><kbd>End</kbd><span>Show all products</span></p>
            <p><kbd>Home</kbd><span>Return to the first product</span></p>
            <p><kbd>F</kbd><span>Toggle follow camera</span></p>
            <p><kbd>M</kbd><span>Open the seller map for this look</span></p>
            <p><kbd>E</kbd><span>Export the action plan</span></p>
            <p><kbd>?</kbd><span>Show or hide this guide</span></p>
            <p><kbd>Esc</kbd><span>Close an open overlay</span></p>
          </div>
        </section>
      )}
      {marketProduct && (
        <MarketMapExplorer
          key={marketProduct.productId}
          product={marketProduct}
          reducedMotion={reducedMotion}
          onClose={() => setMarketProduct(null)}
        />
      )}
    </main>
  );
}

const MARKET_SUGGESTIONS = [
  { label: "Taiwan", country: "Taiwan" },
  { label: "United States", country: "United States" },
  { label: "Japan", country: "Japan" },
  { label: "Canada", country: "Canada" },
  { label: "Europe · Germany", country: "Germany" },
  { label: "Europe · France", country: "France" },
];

function MarketMapExplorer({
  product,
  reducedMotion,
  onClose,
}: {
  product: EvidenceProductSummary;
  reducedMotion: boolean;
  onClose: () => void;
}) {
  const [country, setCountry] = useState("");
  const [response, setResponse] = useState<ProductMarketResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function searchCountry(countryName = country) {
    const requestedCountry = countryName.trim();
    if (requestedCountry.length < 2) {
      setError("Enter a country name first.");
      return;
    }
    setCountry(requestedCountry);
    setLoading(true);
    setError("");
    try {
      const result = await fetch("/api/products/markets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productId: product.productId,
          name: product.name,
          category: product.category,
          productUrl: product.productUrl,
          country: requestedCountry,
        }),
      });
      const data: unknown = await result.json();
      if (!result.ok) {
        const message = data && typeof data === "object" && "error" in data && typeof data.error === "string"
          ? data.error
          : "Country seller search failed.";
        throw new Error(message);
      }
      if (!isProductMarketResponse(data)) throw new Error("Country seller search returned an invalid result.");
      setResponse(data);
    } catch (caught) {
      setResponse(null);
      setError(caught instanceof Error ? caught.message : "Country seller search failed.");
    } finally {
      setLoading(false);
    }
  }

  const result = response?.result ?? null;
  return (
    <section className="market-explorer" role="dialog" aria-modal="true" aria-labelledby="market-explorer-title">
      <div className="market-explorer__bar">
        <div>
          <span><GlobeIcon /> Global product map</span>
          <h2 id="market-explorer-title">Where can I buy {product.name}?</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close country seller explorer">Close ×</button>
      </div>
      <div className="market-explorer__body">
        <div className="market-map" aria-label="Interactive flat world seller map">
          <Canvas camera={{ position: [0, 0, 8.35], fov: 43, near: 0.1, far: 30 }} dpr={[1, 1.5]}>
            <color attach="background" args={["#020b08"]} />
            <ambientLight intensity={0.6} />
            <directionalLight position={[4, 3, 5]} intensity={3.2} color="#dfffa0" />
            <MarketMapScene result={result} reducedMotion={reducedMotion} />
            <OrbitControls enableRotate={false} screenSpacePanning minDistance={6.2} maxDistance={12} />
          </Canvas>
          <div className="market-map__caption">
            {result?.countryCode
              ? <><strong>{result.countryCode}</strong><span>{result.countryName} · {result.sellers.length} seller page{result.sellers.length === 1 ? "" : "s"}</span></>
              : <><strong>WORLD</strong><span>Search a country to place it on the map</span></>}
          </div>
        </div>
        <div className="market-results">
          <form onSubmit={(event) => { event.preventDefault(); void searchCountry(); }}>
            <label htmlFor="market-country">Country or market</label>
            <div>
              <input
                id="market-country"
                value={country}
                onChange={(event) => setCountry(event.target.value)}
                placeholder="Example: Taiwan"
                autoComplete="country-name"
                disabled={loading}
              />
              <button type="submit" disabled={loading}>{loading ? "Searching live web…" : "Find sellers"}</button>
            </div>
          </form>
          <div className="market-suggestions" aria-label="Suggested countries">
            {MARKET_SUGGESTIONS.map((suggestion) => (
              <button type="button" key={suggestion.label} onClick={() => void searchCountry(suggestion.country)} disabled={loading}>{suggestion.label}</button>
            ))}
          </div>
          {!response && !loading && !error && (
            <div className="market-results__empty">
              <GlobeIcon />
              <strong>Choose the shopper’s country</strong>
              <p>MayIAgent will look for exact local product pages and position the result on the world map.</p>
            </div>
          )}
          {loading && (
            <div className="market-results__empty market-results__empty--loading">
              <SparkIcon />
              <strong>Checking local product pages</strong>
              <p>The first search can take about a minute. A saved product-country result is reused from SQLite for seven days.</p>
            </div>
          )}
          {error && <div className="market-results__error"><WarningIcon /> {error}</div>}
          {response && !loading && (
            <div className="market-results__list">
              <header>
                <div><strong>{result?.countryName}</strong><span>{response.cached ? "Reused saved SQLite result" : "Live web search"}</span></div>
                <small>{result ? new Date(result.checkedAt).toLocaleString() : ""}</small>
              </header>
              {result?.status === "found" ? result.sellers.map((seller) => (
                <a key={seller.url} href={seller.url} target="_blank" rel="noreferrer">
                  <div>
                    <strong>{seller.sellerName}</strong>
                    <span>{seller.sellerType.replaceAll("-", " ")} · {seller.confidence} match</span>
                  </div>
                  <div>
                    <b>{seller.availability.replaceAll("-", " ")}</b>
                    {seller.price && <em>{seller.price}{seller.currency ? ` · ${seller.currency}` : ""}</em>}
                  </div>
                  <p>{seller.evidence || "Exact product page found."}{seller.shippingNote ? ` ${seller.shippingNote}` : ""}</p>
                  <ArrowIcon />
                </a>
              )) : (
                <div className="market-results__empty">
                  <WarningIcon />
                  <strong>No exact local seller page verified</strong>
                  <p>{result?.rationale}</p>
                </div>
              )}
              {response.warning && <p className="market-results__warning">{response.warning}</p>}
            </div>
          )}
          <p className="market-results__trust"><ShieldIcon /> Seller pages, prices, stock, and shipping can change. Confirm every detail on the linked site before buying. MayIAgent does not rank a “best” seller.</p>
        </div>
      </div>
    </section>
  );
}

function RunwayFallback({ lineup }: { lineup: RunwayEntry[] }) {
  return (
    <div className="runway-fallback">
      <strong>3D runway unavailable</strong>
      <span>Your collection in its evidence-based show order:</span>
      <ol>
        {lineup.map((entry) => (
          <li key={entry.rank}>{entry.product.name} — {formatMoney(entry.product.metrics.grossSales, entry.product.currency)}</li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- 3D scene internals ---------- */

function ShowDirector({
  lookKey,
  phase,
  playing,
  speed,
  autoCam,
  walkerRef,
  controlsRef,
  onAdvance,
}: {
  lookKey: number;
  phase: Phase;
  playing: boolean;
  speed: Speed;
  autoCam: boolean;
  walkerRef: React.RefObject<THREE.Group | null>;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  onAdvance: () => void;
}) {
  const show = useRef({ t: 0, phase: "" as Phase | "", key: -1 });
  const desired = useRef({ position: new THREE.Vector3(), target: new THREE.Vector3() });

  useFrame((_, delta) => {
    const state = show.current;
    if (state.phase !== phase || state.key !== lookKey) {
      state.t = 0;
      state.phase = phase;
      state.key = lookKey;
    }
    if (playing) state.t += delta * speed;
    const t = state.t;

    const walker = walkerRef.current;
    if (walker && phase !== "finale") {
      if (phase === "walk") {
        const progress = easeOutCubic(Math.min(t / WALK_SECONDS, 1));
        walker.position.z = THREE.MathUtils.lerp(START_Z, FRONT_Z, progress);
      } else {
        walker.position.z = FRONT_Z;
      }
    }

    if (playing && phase !== "finale" && t >= (phase === "walk" ? WALK_SECONDS : POSE_SECONDS)) {
      onAdvance();
      return;
    }

    const controls = controlsRef.current;
    if (autoCam && controls) {
      const { position, target } = desired.current;
      if (phase === "finale" || !walker) {
        position.set(0, 4.4, 13.2);
        target.set(0, 1.3, 3.2);
      } else if (phase === "walk") {
        const z = walker.position.z;
        position.set(5.6, 2.5, z + 6.4);
        target.set(0, 1.6, z);
      } else {
        const angle = t * 0.22 + 0.7;
        position.set(Math.sin(angle) * 7.4, 2.8, FRONT_Z + Math.cos(angle) * 7.4);
        target.set(0, 1.5, FRONT_Z);
      }
      const lambda = 2.3;
      const camera = controls.object;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, position.x, lambda, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, position.y, lambda, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, position.z, lambda, delta);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, target.x, lambda, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, target.y, lambda, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, target.z, lambda, delta);
      controls.update();
    }
  });
  return null;
}

function Walker({
  entry,
  productUrl,
  phase,
  reducedMotion,
  hideLabel,
  groupRef,
  onSelect,
}: {
  entry: RunwayEntry;
  productUrl?: string;
  phase: Phase;
  reducedMotion: boolean;
  hideLabel: boolean;
  groupRef: React.RefObject<THREE.Group | null>;
  onSelect: () => void;
}) {
  const spin = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!spin.current || reducedMotion) return;
    if (phase === "pose") spin.current.rotation.y += delta * 0.5;
    else spin.current.rotation.y = THREE.MathUtils.damp(spin.current.rotation.y, 0, 4, delta);
  });
  return (
    <group
      ref={groupRef}
      position={[0, 0, START_Z]}
      onClick={(event) => { event.stopPropagation(); onSelect(); }}
      onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { document.body.style.cursor = ""; }}
    >
      {/* hover disc */}
      <mesh position={[0, 0.55, 0]}>
        <cylinderGeometry args={[1.15, 1.32, 0.09, 40]} />
        <meshStandardMaterial color="#0f231b" roughness={0.5} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.61, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.02, 1.14, 48]} />
        <meshStandardMaterial color={entry.accent} emissive={entry.accent} emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <pointLight position={[0, 1.4, 0]} intensity={11} distance={6.5} color={entry.accent} />
      {/* floating product */}
      <group ref={spin}>
        <Float speed={reducedMotion ? 0 : 1.6} rotationIntensity={reducedMotion ? 0 : 0.25} floatIntensity={reducedMotion ? 0 : 0.9} floatingRange={[0, 0.18]}>
          <group position={[0, 1.7, 0]}>
            <ProductModel kind={entry.model} accent={entry.accent} reducedMotion={reducedMotion} productUrl={productUrl} />
          </group>
        </Float>
      </group>
      {!hideLabel && (
        <Html center position={[0, 3.15, 0]} distanceFactor={9} className="runway-tag runway-tag--interactive">
          <button type="button" onClick={onSelect} aria-label={`View details for ${entry.product.name}`}>
            <small>Look {entry.look}</small>
            <strong>{entry.product.name}</strong>
            <span><i style={{ background: entry.accent }} />{formatMoney(entry.product.metrics.grossSales, entry.product.currency)} reported</span>
            <em>View product evidence</em>
          </button>
        </Html>
      )}
    </group>
  );
}

function FunnelHologram({ entry, reducedMotion }: { entry: RunwayEntry; reducedMotion: boolean }) {
  const bars = useRef<THREE.Group>(null);
  const born = useRef(0);
  useFrame((_, delta) => {
    born.current += delta;
    const progress = reducedMotion ? 1 : easeOutCubic(Math.min(born.current / 0.9, 1));
    if (bars.current) bars.current.scale.y = Math.max(progress, 0.001);
  });
  return (
    <group>
      <group ref={bars} position={[0, 0.12, FRONT_Z - 2.3]}>
        {entry.funnel.map((step, stepIndex) => {
          const height = step.height * 1.7;
          return (
            <mesh key={step.id} position={[(stepIndex - 2) * 0.52, height / 2, 0]}>
              <boxGeometry args={[0.3, height, 0.3]} />
              <meshStandardMaterial color={entry.accent} emissive={entry.accent} emissiveIntensity={0.75} transparent opacity={0.72} toneMapped={false} />
            </mesh>
          );
        })}
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3, 0.9]} />
          <meshBasicMaterial color={entry.accent} transparent opacity={0.12} />
        </mesh>
      </group>
      <Html center position={[3.2, 2.2, FRONT_Z]} distanceFactor={9} className="runway-holo">
        <div>
          <small>Conversion hologram</small>
          {entry.funnel.map((step) => (
            <p key={step.id}><span>{step.label}</span><strong>{formatCount(step.value)}</strong></p>
          ))}
          {entry.conversion !== null && <em>{(entry.conversion * 100).toFixed(1)}% of clicks became orders</em>}
        </div>
      </Html>
    </group>
  );
}

function StageLights({
  entry,
  walkerRef,
  reducedMotion,
  finale,
}: {
  entry: RunwayEntry;
  walkerRef: React.RefObject<THREE.Group | null>;
  reducedMotion: boolean;
  finale: boolean;
}) {
  const followSpot = useRef<THREE.SpotLight>(null);
  const followTarget = useRef<THREE.Object3D>(null);
  const sweepA = useRef<THREE.SpotLight>(null);
  const sweepB = useRef<THREE.SpotLight>(null);
  const sweepTargetA = useRef<THREE.Object3D>(null);
  const sweepTargetB = useRef<THREE.Object3D>(null);

  useEffect(() => {
    if (followSpot.current && followTarget.current) followSpot.current.target = followTarget.current;
    if (sweepA.current && sweepTargetA.current) sweepA.current.target = sweepTargetA.current;
    if (sweepB.current && sweepTargetB.current) sweepB.current.target = sweepTargetB.current;
  }, []);

  useFrame(({ clock }) => {
    const walker = walkerRef.current;
    if (followTarget.current) {
      if (walker && !finale) followTarget.current.position.set(walker.position.x, 1.4, walker.position.z);
      else followTarget.current.position.set(0, 1.4, FRONT_Z);
    }
    if (followSpot.current) {
      const z = walker && !finale ? walker.position.z : FRONT_Z;
      followSpot.current.position.set(0, 9, z + 2.5);
      followSpot.current.intensity = 170 + 230 * entry.spotlight;
    }
    if (!reducedMotion) {
      const t = clock.elapsedTime;
      if (sweepTargetA.current) sweepTargetA.current.position.set(Math.sin(t * 0.5) * 4, 0.2, FRONT_Z - 4 + Math.cos(t * 0.35) * 5);
      if (sweepTargetB.current) sweepTargetB.current.position.set(Math.sin(t * 0.42 + 2) * -4, 0.2, FRONT_Z - 2 + Math.sin(t * 0.3) * 5);
    }
  });

  return (
    <group>
      <ambientLight intensity={0.52} color="#b9d4c3" />
      <hemisphereLight args={["#c9f15a", "#03120a", 0.5]} />
      <spotLight ref={followSpot} angle={0.42} penumbra={0.75} distance={30} color="#f2ffe8" />
      <object3D ref={followTarget} />
      <spotLight ref={sweepA} position={[-7, 7.5, FRONT_Z - 3]} angle={0.3} penumbra={0.9} distance={28} intensity={26} color={entry.accent} />
      <spotLight ref={sweepB} position={[7, 7.5, FRONT_Z - 3]} angle={0.3} penumbra={0.9} distance={28} intensity={22} color="#8ecfff" />
      <object3D ref={sweepTargetA} />
      <object3D ref={sweepTargetB} />
      <pointLight position={[0, 2.2, -13.6]} intensity={16} distance={9} color="#c9f15a" />
    </group>
  );
}

function StageSet({ accent, finale, hideLabels }: { accent: string; finale: boolean; hideLabels: boolean }) {
  return (
    <group>
      {/* showroom floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <circleGeometry args={[34, 48]} />
        <meshStandardMaterial color="#050d09" roughness={0.95} />
      </mesh>
      {finale ? (
        <group>
          <mesh position={[0, 0.02, 3.2]}>
            <boxGeometry args={[11.5, 0.12, 4.5]} />
            <meshStandardMaterial color="#0b1d15" roughness={0.62} metalness={0.24} />
          </mesh>
          <ContactShadows position={[0, 0.1, 3.2]} opacity={0.68} scale={13} blur={2.4} far={6} color="#000000" />
        </group>
      ) : (
        <>
          {/* runway strip */}
          <mesh position={[0, 0.02, -3.5]}>
            <boxGeometry args={[2.7, 0.1, 21]} />
            <meshStandardMaterial color="#0d2018" roughness={0.6} metalness={0.25} />
          </mesh>
          {[-1.32, 1.32].map((x) => (
            <mesh key={x} position={[x, 0.085, -3.5]}>
              <boxGeometry args={[0.05, 0.02, 21]} />
              <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} toneMapped={false} />
            </mesh>
          ))}
          {/* front stage rings */}
          {[3.2, 2.2].map((radius) => (
            <mesh key={radius} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, FRONT_Z]}>
              <ringGeometry args={[radius - 0.05, radius + 0.05, 64]} />
              <meshBasicMaterial color={accent} transparent opacity={0.5} />
            </mesh>
          ))}
          <ContactShadows position={[0, 0.02, FRONT_Z]} opacity={0.6} scale={10} blur={2.2} far={5} color="#000000" />
          {/* entrance glow door */}
          <mesh position={[0, 1.7, -14]}>
            <boxGeometry args={[2.6, 3.4, 0.14]} />
            <meshStandardMaterial color="#0a1a12" emissive="#c9f15a" emissiveIntensity={0.4} />
          </mesh>
          <mesh position={[0, 3.62, -13.9]}>
            <boxGeometry args={[3.2, 0.28, 0.2]} />
            <meshStandardMaterial color="#10241b" emissive={accent} emissiveIntensity={0.8} />
          </mesh>
          {!hideLabels && <Html center position={[0, 4.15, -13.65]} distanceFactor={11} className="runway-door-sign"><span>MAYI / ATELIER</span></Html>}
        </>
      )}
    </group>
  );
}

function Crowd({ reducedMotion, finale }: { reducedMotion: boolean; finale: boolean }) {
  if (finale) {
    return (
      <group>
        <Sparkles count={130} scale={[12, 3.2, 7]} position={[0, 2, 2.4]} size={2.5} speed={reducedMotion ? 0 : 0.2} color="#9fd8b8" opacity={0.42} />
        <Sparkles count={32} scale={[10, 2.5, 6]} position={[0, 2.4, 2.8]} size={7} speed={reducedMotion ? 0 : 1.3} color="#ffffff" opacity={0.42} noise={7} />
      </group>
    );
  }
  return (
    <group>
      <Sparkles count={90} scale={[4, 2.4, 20]} position={[-5.4, 1.4, -3]} size={2.2} speed={reducedMotion ? 0 : 0.18} color="#9fd8b8" opacity={0.4} />
      <Sparkles count={90} scale={[4, 2.4, 20]} position={[5.4, 1.4, -3]} size={2.2} speed={reducedMotion ? 0 : 0.18} color="#9fd8b8" opacity={0.4} />
      {/* camera flashes from the crowd */}
      <Sparkles count={26} scale={[11, 2, 18]} position={[0, 2.1, -2]} size={7} speed={reducedMotion ? 0 : 1.6} color="#ffffff" opacity={0.5} noise={8} />
    </group>
  );
}

function Finale({ lineup, direction, reducedMotion, hideLabels, onSelect }: { lineup: RunwayEntry[]; direction: CollectionDirection; reducedMotion: boolean; hideLabels: boolean; onSelect: (rank: number) => void }) {
  const columnOrder = [0, -1, 1, -2, 2];
  return (
    <group>
      {lineup.map((entry, slot) => {
        const row = Math.floor(slot / columnOrder.length);
        const column = columnOrder[slot % columnOrder.length];
        const firstRow = row === 0;
        const height = firstRow ? [1.08, 0.8, 0.66, 0.44, 0.44][slot] : 0.34;
        const modelScale = firstRow ? [0.78, 0.68, 0.64, 0.54, 0.54][slot] : 0.48;
        const radius = firstRow && slot < 3 ? 0.78 : 0.64;
        const color = entry.medal ? MEDAL_COLORS[entry.medal] : entry.accent;
        const role = direction.products.find((item) => item.productId === entry.product.productId)?.role.replaceAll("-", " ") ?? "product";
        const x = column * 2.18;
        const z = 3.55 - row * 2.15;
        return (
          <group
            key={entry.rank}
            position={[x, row * 0.18, z]}
            onClick={(event) => { event.stopPropagation(); onSelect(entry.rank); }}
            onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = "pointer"; }}
            onPointerOut={() => { document.body.style.cursor = ""; }}
          >
            <mesh position={[0, height / 2, 0]}>
              <cylinderGeometry args={[radius, radius + 0.09, height, 36]} />
              <meshStandardMaterial color="#10241b" roughness={0.55} metalness={0.35} />
            </mesh>
            <mesh position={[0, height + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[radius - 0.1, radius, 44]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.8} toneMapped={false} />
            </mesh>
            <pointLight position={[0, height + 1.1, 0]} intensity={5} distance={3.8} color={color} />
            <Float speed={reducedMotion ? 0 : 1.15} rotationIntensity={0} floatIntensity={reducedMotion ? 0 : 0.5} floatingRange={[0, 0.08]}>
              <group position={[0, height + 0.75, 0]} scale={modelScale}>
                <ProductModel kind={entry.model} accent={entry.accent} reducedMotion={reducedMotion} productUrl={entry.product.productUrl} />
              </group>
            </Float>
            {!hideLabels && (
              <Html center position={[0, height + 1.75 + modelScale, 0]} distanceFactor={11} className="runway-tag runway-tag--medal runway-tag--interactive">
                <button type="button" onClick={() => onSelect(entry.rank)} aria-label={`View details for ${entry.product.name}`}>
                  <small style={{ color }}>#{String(entry.rank + 1).padStart(2, "0")} · {role}</small>
                  <strong>{entry.product.name}</strong>
                  <span>{formatMoney(entry.product.metrics.grossSales, entry.product.currency)} reported</span>
                  <em>View product evidence</em>
                </button>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

const CONFETTI_COUNT = 120;

/** Deterministic pseudo-random so render stays pure for the lint rules. */
function pseudo(seed: number): number {
  const value = Math.sin(seed * 127.1) * 43758.5453;
  return value - Math.floor(value);
}

function Confetti({ burst, reducedMotion }: { burst: Burst; reducedMotion: boolean }) {
  return (
    <group>
      {Array.from({ length: CONFETTI_COUNT }, (_, index) => (
        <ConfettiPiece key={index} index={index} burst={burst} reducedMotion={reducedMotion} />
      ))}
    </group>
  );
}

function ConfettiPiece({ index, burst, reducedMotion }: { index: number; burst: Burst; reducedMotion: boolean }) {
  const piece = useRef<THREE.Mesh>(null);
  const sim = useRef({
    velocity: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    life: Number.POSITIVE_INFINITY,
    size: 1,
  });

  useEffect(() => {
    const mesh = piece.current;
    const state = sim.current;
    if (!mesh || reducedMotion || burst.key === 0) return;
    const seed = index * 7.13 + burst.key * 3.71;
    const alive = Math.floor(CONFETTI_COUNT * Math.min(burst.scale, 1));
    if (index >= alive) {
      state.life = Number.POSITIVE_INFINITY;
      return;
    }
    const angle = pseudo(seed) * Math.PI * 2;
    const spread = 0.5 + pseudo(seed + 1) * 2.2;
    mesh.position.set(...burst.origin);
    state.velocity.set(Math.cos(angle) * spread, 2.8 + pseudo(seed + 2) * 3.4, Math.sin(angle) * spread);
    state.spin.set(pseudo(seed + 3) * 7, pseudo(seed + 4) * 7, pseudo(seed + 5) * 7);
    state.size = 0.55 + pseudo(seed + 6) * 0.8;
    state.life = 0;
  }, [burst, index, reducedMotion]);

  useFrame((_, delta) => {
    const mesh = piece.current;
    const state = sim.current;
    if (!mesh) return;
    if (state.life > 3.4) {
      mesh.visible = false;
      return;
    }
    state.life += delta;
    state.velocity.y -= 3.6 * delta;
    state.velocity.multiplyScalar(1 - 0.55 * delta);
    mesh.position.addScaledVector(state.velocity, delta);
    mesh.rotation.x += state.spin.x * delta;
    mesh.rotation.y += state.spin.y * delta;
    mesh.rotation.z += state.spin.z * delta;
    const fade = state.life > 2.6 ? Math.max(0.0001, (3.4 - state.life) / 0.8) : 1;
    mesh.scale.setScalar(state.size * fade);
    mesh.visible = true;
  });

  const color = burst.colors.length > 0 ? burst.colors[index % burst.colors.length] : "#ffffff";
  return (
    <mesh ref={piece} visible={false}>
      <planeGeometry args={[0.085, 0.14]} />
      <meshBasicMaterial color={color} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}
