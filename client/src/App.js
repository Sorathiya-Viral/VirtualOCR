/**
 * @module VirtualOCR_Frontend
 * @version 2.6.0 Enterprise
 * @description Primary React interface. Features Figma-style canvas manipulation 
 * (Ctrl-restricted), interactive OCR text overlay, and Book-Shelf module loading.
 * * @performance Implements AbortControllers for API race-conditions.
 * @security React inherently escapes variables placed in the DOM, neutralizing XSS.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import brandImage from './logo512-trans.png';
import {
  PanelLeftClose, PanelLeft, Terminal, DatabaseSearch, Play, Layers,
  ChevronLeft, ChevronRight, X, Copy, Check, Clock, Library,
  ShieldCheck, Cpu, Code2, Lock, Zap, Server, Info, ArrowLeft
} from 'lucide-react';
import './App.css';

const VirtualOCR = () => {
  // --- View State ---
  const [showAboutPage, setShowAboutPage] = useState(false);

  // --- Workspace & Module State ---
  const [modules, setModules] = useState([]);
  const [selectedModule, setSelectedModule] = useState("");
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);

  // --- OCR Engine State ---
  const [ocrText, setOcrText] = useState("");
  const [ocrBlocks, setOcrBlocks] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrMode, setOcrMode] = useState('local');
  const [errorMsg, setErrorMsg] = useState("");
  const [isCopied, setIsCopied] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  // --- UI Layout State ---
  const [isCtrlPressed, setIsCtrlPressed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [showOutputPanel, setShowOutputPanel] = useState(false);

  // --- Canvas Matrices ---
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [imageLoaded, setImageLoaded] = useState(false);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const viewerRef = useRef(null);
  const thumbnailRefs = useRef({});
  const moduleAbortController = useRef(null); // Performance: Prevent fetch race conditions

  // --- 1. System Clock Initialization ---
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (date) => date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  const formatIndianDate = (date) => {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${date.getFullYear()}`;
  };

  // --- 2. Global Keyboard Modifier Registration ---
  useEffect(() => {
    const handleKeyDown = (e) => { if (e.key === 'Control' || e.key === 'Meta') setIsCtrlPressed(true); };
    const handleKeyUp = (e) => { if (e.key === 'Control' || e.key === 'Meta') setIsCtrlPressed(false); };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // --- 3. Workspace Data Fetching ---
  useEffect(() => {
    const fetchModules = async () => {
      try {
        const res = await fetch('http://localhost:5000/api/modules');
        const data = await res.json();
        if (data.modules && data.modules.length > 0) {
          setModules(data.modules);
          setSelectedModule(data.modules[0]);
        }
      } catch (err) { setErrorMsg("Gateway offline."); }
    };
    fetchModules();
  }, []);

  // Optimized Book-Shelf Switcher (Cancels stale requests)
  useEffect(() => {
    if (!selectedModule) return;
    if (moduleAbortController.current) moduleAbortController.current.abort();
    moduleAbortController.current = new AbortController();

    const fetchFiles = async () => {
      try {
        const res = await fetch(`http://localhost:5000/api/files?module=${encodeURIComponent(selectedModule)}`, {
          signal: moduleAbortController.current.signal
        });
        const data = await res.json();
        if (data.files && data.files.length > 0) {
          setFiles(data.files);
          setSelectedFile(data.files[0]);
          setErrorMsg("");
        } else {
          setFiles([]); setSelectedFile(null); setErrorMsg("No images in this module.");
        }
      } catch (err) {
        if (err.name !== 'AbortError') { setFiles([]); setSelectedFile(null); setErrorMsg("Failed to read module."); }
      }
    };
    fetchFiles();
  }, [selectedModule]);

  // Context Switch Cleanup
  useEffect(() => {
    setImageLoaded(false);
    setTransform({ x: 0, y: 0, scale: 1 });
    setShowOutputPanel(false);
    setOcrText("");
    setOcrBlocks([]);
  }, [selectedFile, selectedModule]);

  // --- 4. Canvas Hardware Event Listeners ---
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const handleNativeWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const scaleAmount = -e.deltaY * 0.001;
      setTransform(prev => ({ ...prev, scale: Math.min(Math.max(0.1, prev.scale + scaleAmount), 5) }));
    };
    viewer.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => { viewer.removeEventListener('wheel', handleNativeWheel); };
  }, [showAboutPage]);

  // Auto-scroll sidebar thumbnails
  useEffect(() => {
    if (!showAboutPage && selectedFile && thumbnailRefs.current[selectedFile.name]) {
      thumbnailRefs.current[selectedFile.name].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedFile, showAboutPage]);

  // --- 5. OCR Execution Pipeline ---
  const handleGenerateOCR = async () => {
    if (!selectedFile) return;

    // STRICT RULE: Output Stream window ONLY opens when using Gemini/AI
    const isAiMode = ocrMode === 'ai';
    setShowOutputPanel(isAiMode);

    setIsProcessing(true);
    setOcrText(`> Initializing ${ocrMode.toUpperCase()} Extraction Pipeline...\n> Mapping data matrices...`);
    setOcrBlocks([]);

    try {
      const imageRes = await fetch(selectedFile.url);
      const blob = await imageRes.blob();
      const fileObj = new File([blob], selectedFile.name, { type: blob.type });

      const formData = new FormData();
      formData.append('image', fileObj);

      const endpoint = isAiMode ? '/api/ocr/ai' : '/api/ocr/local';
      const response = await fetch(`http://localhost:5000${endpoint}`, {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      setOcrText(data.text || "NO_DATA_EXTRACTED");
      setOcrBlocks(data.blocks || []);
    } catch (error) {
      setOcrText(`[FATAL_ERROR]: Connection refused to inference engine.`);
      if (isAiMode) setShowOutputPanel(true); // Expose error log strictly for AI mode
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyText = useCallback(() => {
    if (!ocrText) return;
    navigator.clipboard.writeText(ocrText);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  }, [ocrText]);

  // Canvas Handlers memoized for extreme performance
  const handleImageLoad = useCallback((e) => {
    const img = e.target;
    const container = viewerRef.current;
    if (!container) return;
    const scaleX = (container.clientWidth - 64) / img.naturalWidth;
    const scaleY = (container.clientHeight - 64) / img.naturalHeight;
    setTransform({ x: 0, y: 0, scale: Math.min(scaleX, scaleY, 1) });
    setImageLoaded(true);
  }, []);

  const handleMouseDown = useCallback((e) => {
    if (!isCtrlPressed) return;
    isDragging.current = true;
    dragStart.current = { x: e.clientX - transform.x, y: e.clientY - transform.y };
  }, [isCtrlPressed, transform]);

  const handleMouseMove = useCallback((e) => {
    if (!isDragging.current || !isCtrlPressed) return;
    setTransform(prev => ({ ...prev, x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y }));
  }, [isCtrlPressed]);

  const handleMouseUp = useCallback(() => { isDragging.current = false; }, []);

  const currentIndex = files.findIndex(f => f.name === selectedFile?.name);
  const hasNext = currentIndex < files.length - 1 && currentIndex !== -1;
  const hasPrev = currentIndex > 0;
  const goNext = () => { if (hasNext) setSelectedFile(files[currentIndex + 1]); };
  const goPrev = () => { if (hasPrev) setSelectedFile(files[currentIndex - 1]); };

  return (
    <div className="flex flex-col text-ubuntu-text-main bg-ubuntu-bg h-screen min-w-[1200px]">

      {/* GLOBAL HEADER */}
      <header className="app-header relative z-50">
        <div className="flex flex-row items-center justify-center gap-1 h-24">
          <img src={brandImage} alt="VirtualOCR Logo" height={48} width={48} />
          <div className="flex flex-col items-start">
            <div className="text-[15px] font-bold text-white tracking-widest uppercase">
              Virtual<span className="text-ubuntu-accent">OCR</span>
            </div>
            <div className="text-[12px] text-ubuntu-text-light tracking-widest uppercase">
              v2.6.0 Enterprise
            </div>
          </div>
        </div>

        {/* RIGHT SIDE ALIGNED CONTROLS: Clock & Nav Toggle */}
        <div className="flex items-center gap-4 justify-end h-16">
          <div className="text-[12px] font-mono text-ubuntu-accent bg-ubuntu-text-muted/50 px-4 py-1.5 rounded-full border border-ubuntu-text-muted flex items-center gap-3 backdrop-blur-sm shadow-inner md:flex">
            <Clock size={14} />
            <span className="font-medium tracking-widest">{formatIndianDate(currentTime)}</span>
            <span className="text-ubuntu-text-muted">|</span>
            <span className="font-medium tracking-widest">{formatTime(currentTime)}</span>
          </div>

          <button
            onClick={() => setShowAboutPage(!showAboutPage)}
            className={`text-[12px] font-normal uppercase tracking-widest transition-colors flex items-center gap-2 text-ubuntu-text-light`}
          >
            {showAboutPage ? (
              <div className="flex items-center justify-center">
                <div className="rounded-2xl p-0 w-7 h-7 flex items-center justify-center bg-ubuntu-text-muted/50 border border-ubuntu-text-muted shadow-sm backdrop-blur-md hover:text-ubuntu-accent transition-colors">
                  <ArrowLeft size={16} />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center">
                <div className="rounded-2xl p-0 w-7 h-7 flex items-center justify-center bg-ubuntu-text-muted/50 border border-ubuntu-text-muted shadow-sm backdrop-blur-md hover:text-ubuntu-accent transition-colors">
                  <Info size={16} />
                </div>
              </div>
            )}
          </button>
        </div>
      </header >

      <main className="app-main relative">
        {/* ========================================================================= */}
        {/* ABOUT US / DOCUMENTATION VIEW                                             */}
        {/* ========================================================================= */}
        {showAboutPage ? (
          <div className="flex-1 overflow-y-auto bg-[#F8FAFC] ubuntu-scrollbar" style={{ fontFamily: '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif' }}>
            <div className="bg-ubuntu-text-main text-white pt-24 pb-20 px-8 text-center border-b-4 border-ubuntu-accent">
              <div className="max-w-4xl mx-auto">
                <div className="inline-flex items-center justify-center p-4">
                  <img src={brandImage} alt="VirtualOCR Logo" height={128} width={128} />
                </div>
                <h1 className="text-4xl md:text-6xl font-extrabold mb-6 tracking-tight">
                  Virtual<span className="text-ubuntu-accent">OCR</span> Enterprise
                </h1>
                <p className="text-lg md:text-xl font-light text-gray-300 leading-relaxed max-w-3xl mx-auto">
                  The definitive air-gapped data extraction pipeline. Engineered specifically for cybersecurity professionals, local network environments, and isolated enterprise infrastructure.
                </p>
              </div>
            </div>

            <div className="max-w-5xl mx-auto py-16 px-8 space-y-20">
              <section className="bg-white p-10 rounded-2xl shadow-sm border border-gray-100 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-ubuntu-accent"></div>
                <h2 className="text-2xl font-bold text-ubuntu-text-main mb-4 flex items-center gap-3"><Zap className="text-ubuntu-accent" /> Zero-Trust Philosophy</h2>
                <p className="text-gray-600 leading-relaxed text-lg">
                  In modern enterprise environments dealing with highly sensitive intelligence—such as cybersecurity logs, financial invoices, or proprietary architecture—uploading raw documents to public cloud APIs poses a catastrophic security risk. VirtualOCR solves this by keeping the entire parsing engine <strong>strictly local</strong>. Extract data mathematically, structure it natively, and maintain absolute data sovereignty.
                </p>
              </section>

              <section>
                <h2 className="text-2xl font-bold text-ubuntu-text-main mb-8 flex items-center gap-3 border-b pb-4 border-gray-200"><Server className="text-ubuntu-accent" /> Core Architecture</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                    <h3 className="font-bold text-lg text-ubuntu-text-main mb-2 flex items-center gap-2"><Layers size={18} className="text-ubuntu-accent" /> Frontend Layer</h3>
                    <p className="text-gray-600 text-sm leading-relaxed">Built on <strong>React 18</strong> and <strong>Tailwind CSS</strong> utilizing the official Canonical Ubuntu design language. Features a hardware-accelerated Figma-style canvas and XSS-immune Markdown rendering.</p>
                  </div>
                  <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                    <h3 className="font-bold text-lg text-ubuntu-text-main mb-2 flex items-center gap-2"><Lock size={18} className="text-ubuntu-accent" /> Middleware Gateway</h3>
                    <p className="text-gray-600 text-sm leading-relaxed">Powered by <strong>Node.js / Express</strong>. Acts as a strict firewall implementing Helmet security headers, Multer payload validation, and robust anti-DoS rate limiting.</p>
                  </div>
                  <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                    <h3 className="font-bold text-lg text-ubuntu-text-main mb-2 flex items-center gap-2"><Cpu size={18} className="text-ubuntu-accent" /> Inference Engine</h3>
                    <p className="text-gray-600 text-sm leading-relaxed">A specialized <strong>Python 3.12</strong> microservice running FastAPI and OpenCV. Drives the localized PaddleOCR neural network and performs complex spatial mathematics.</p>
                  </div>
                  <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                    <h3 className="font-bold text-lg text-ubuntu-text-main mb-2 flex items-center gap-2"><Code2 size={18} className="text-ubuntu-accent" /> Spatial Structurizer</h3>
                    <p className="text-gray-600 text-sm leading-relaxed">Our proprietary algorithmic logic engine that rebuilds tables, paragraphs, and lists into perfect Markdown based entirely on Y-Center alignment and font-scale deltas.</p>
                  </div>
                </div>
              </section>

              <section className="bg-ubuntu-text-main text-white p-10 md:p-14 rounded-3xl shadow-xl">
                <h2 className="text-2xl font-bold mb-10 flex items-center gap-3">Operational Features</h2>
                <div className="space-y-8">
                  <div className="flex items-start gap-4">
                    <div className="mt-1 bg-white/10 p-2 rounded-lg text-ubuntu-accent"><Library size={24} /></div>
                    <div>
                      <h4 className="text-xl font-bold mb-2">Dynamic Book-Shelf Workspace</h4>
                      <p className="text-gray-300 leading-relaxed text-sm">The orchestrator dynamically maps local sub-directories into selectable modules on the frontend. This isolates specific document clusters without hardcoding brittle file paths.</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="mt-1 bg-white/10 p-2 rounded-lg text-ubuntu-accent"><Terminal size={24} /></div>
                    <div>
                      <h4 className="text-xl font-bold mb-2">Micro-Precision Interactive Overlay</h4>
                      <p className="text-gray-300 leading-relaxed text-sm">Extracted coordinate matrices project an invisible, perfectly-scaled HTML layer over the image. Strict CSS (<code>white-space: nowrap</code>) prevents browser layout shifts, unlocking 1:1 native text selection directly off rasterized images.</p>
                    </div>
                  </div>
                </div>
              </section>

              <section>
                <h2 className="text-2xl font-bold text-ubuntu-text-main mb-6 flex items-center gap-3 border-b pb-4 border-gray-200"><ShieldCheck className="text-ubuntu-accent" /> OWASP Top 10 Security Posture</h2>
                <div className="overflow-hidden border border-gray-200 rounded-xl shadow-sm bg-white">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                        <th className="p-5 font-semibold w-1/3">Vulnerability Class</th>
                        <th className="p-5 font-semibold">Engineered Mitigation</th>
                      </tr>
                    </thead>
                    <tbody className="text-sm text-gray-700">
                      <tr className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="p-5 font-bold text-ubuntu-text-main border-r border-gray-100">A01: Broken Access Control</td>
                        <td className="p-5 leading-relaxed">Python/Node backends utilize <code className="bg-gray-100 px-1 py-0.5 rounded text-red-600">path.resolve</code> to definitively lock directory traversal bounds and payloads.</td>
                      </tr>
                      <tr className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="p-5 font-bold text-ubuntu-text-main border-r border-gray-100">A03: Injection (XSS)</td>
                        <td className="p-5 leading-relaxed">React inherently escapes DOM injections. Multer enforces strict MIME-type checks to block executable shell scripts hiding inside image extensions.</td>
                      </tr>
                      <tr className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="p-5 font-bold text-ubuntu-text-main border-r border-gray-100">A04: Insecure Design (DoS)</td>
                        <td className="p-5 leading-relaxed">OpenCV explicitly rejects image matrices over 8,000px, neutralizing Decompression Bomb vectors. Express API is hardware rate-limited.</td>
                      </tr>
                      <tr className="hover:bg-gray-50 transition-colors">
                        <td className="p-5 font-bold text-ubuntu-text-main border-r border-gray-100">A08: Data Integrity</td>
                        <td className="p-5 leading-relaxed">Zero-trace ephemeral file handling. Buffers written to <code className="bg-gray-100 px-1 py-0.5 rounded text-red-600">/tmp</code> are guaranteed wiped via strict <code>try/finally</code> architectures.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="text-center pt-10 pb-20 text-gray-400 text-sm border-t border-gray-200">
                <p className="uppercase tracking-widest font-bold mb-2">Developed & Architected by Sorathiya Viral</p>
                <p>Sileosec Private Limited • May 2026</p>
              </div>
            </div>
          </div>
        ) : (
          /* ========================================================================= */
          /* MAIN WORKSPACE VIEW                                                       */
          /* ========================================================================= */
          <>
            <aside className={`app-sidebar ${isSidebarOpen ? 'w-[280px]' : 'w-0 border-r-0'}`}>
              {/* DYNAMIC BOOK-SHELF WIDGET */}
              <div className="p-5 pb-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest font-bold">
                <Library size={16} className="text-ubuntu-accent" /> Book-Shelf Workspace
              </div>
              <div className="px-5 py-2 mb-4 grid grid-cols-1 gap-2">
                {modules.length === 0 && <span className="text-[10px] text-ubuntu-text-light col-span-2">No modules found...</span>}
                {modules.map(mod => (
                  <button
                    key={mod}
                    title={mod}
                    onClick={() => setSelectedModule(mod)}
                    className={`p-2 text-left rounded border transition-all duration-200 overflow-hidden ${selectedModule === mod
                      ? 'border-ubuntu-accent/40 bg-ubuntu-accent/10 text-ubuntu-text-main font-bold shadow-inner'
                      : 'border-ubuntu-border bg-white text-ubuntu-text-muted hover:border-ubuntu-accent/50 hover:bg-ubuntu-bg'
                      }`}
                  >
                    <span className="text-[10px] uppercase tracking-wider truncate block w-full font-medium">{mod}</span>
                  </button>
                ))}
              </div>

              <div className="px-5 pb-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest mb-2 w-[280px] font-bold">
                <DatabaseSearch size={14} className="text-ubuntu-accent" /> Available Pages
              </div>

              <div className="flex-1 overflow-y-auto px-4 pb-6 py-2 ubuntu-scrollbar w-[280px]">
                {files.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {files.map((file, idx) => {
                      const isActive = selectedFile?.name === file.name;
                      return (
                        <button
                          key={idx}
                          ref={(el) => (thumbnailRefs.current[file.name] = el)}
                          onClick={() => setSelectedFile(file)}
                          className={`group flex flex-col items-center text-left w-full transition-all duration-200 ${isActive ? 'opacity-100' : 'opacity-70 hover:opacity-100'}`}
                        >
                          <div className={`relative w-full aspect-[3/4] bg-white rounded-lg border shadow-sm overflow-hidden flex items-center justify-center mb-2 transition-all duration-200 ${isActive ? 'border-ubuntu-accent ring-2 ring-ubuntu-accent/30' : 'border-ubuntu-border group-hover:border-ubuntu-accent/50'}`}>
                            <img
                              src={file.url}
                              alt={file.name}
                              className="w-full h-full object-cover"
                              onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }}
                            />
                            <div className="hidden absolute inset-0 items-center justify-center bg-ubuntu-bg text-ubuntu-text-light text-[10px] uppercase tracking-widest">NO PREVIEW</div>
                          </div>
                          <span className={`text-[10px] truncate w-full text-center px-1 ${isActive ? 'text-ubuntu-text-main font-bold' : 'text-ubuntu-text-light'}`}>{file.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 p-4 border border-dashed border-ubuntu-border rounded text-ubuntu-text-light text-[12px] text-center bg-ubuntu-bg">
                    {errorMsg || "Directory empty."}
                  </div>
                )}
              </div>
            </aside>

            <div className="flex-1 flex flex-col bg-ubuntu-bg relative overflow-hidden">
              <div className="toolbar">
                <div className="flex items-center gap-4">
                  <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="text-ubuntu-accent hover:text-ubuntu-text-muted transition-colors p-1" title="Toggle Sidebar">
                    {isSidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
                  </button>
                  <div className="w-px h-5 bg-ubuntu-border"></div>
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-bold text-ubuntu-text-muted tracking-wide uppercase">{selectedFile ? selectedFile.name : 'NO_FILE_SELECTED'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  {selectedFile && (
                    <div className="flex items-center gap-1 border-r border-ubuntu-border pr-4">
                      <button onClick={goPrev} disabled={!hasPrev} className="icon-btn"><ChevronLeft size={14} /></button>
                      <button onClick={goNext} disabled={!hasNext} className="icon-btn"><ChevronRight size={14} /></button>
                    </div>
                  )}

                  <div className="flex items-center gap-3 p-1.5 px-0">
                    <div
                      role="switch"
                      aria-checked={ocrMode === 'ai'}
                      onClick={() => setOcrMode(ocrMode === 'local' ? 'ai' : 'local')}
                      className={`relative inline-flex items-center h-8 w-50 rounded-full p-0.5 cursor-pointer select-none transition-colors ${ocrMode === 'ai' ? 'bg-ubuntu-accent/10' : 'bg-ubuntu-text-light/20'}`}
                    >
                      <div
                        aria-hidden
                        className={`absolute top-0.5 left-0.5 h-7 w-24 rounded-full bg-white shadow transition-transform duration-200 ease-in-out ${ocrMode === 'ai' ? 'translate-x-24' : 'translate-x-0'}`}
                      />
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setOcrMode('local'); }}
                        className={`relative z-10 w-24 text-[11px] uppercase tracking-wider text-center py-1 rounded-full transition-colors ${ocrMode === 'local' ? 'text-ubuntu-text-main font-medium' : 'text-ubuntu-text-light'}`}
                      >
                        In-Built
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setOcrMode('ai'); }}
                        className={`relative z-10 w-24 text-[11px] uppercase tracking-wider text-center py-1 rounded-full transition-colors ${ocrMode === 'ai' ? 'text-ubuntu-accent font-semibold' : 'text-ubuntu-text-light'}`}
                      >
                        Gemini-2.5
                      </button>
                    </div>
                  </div>

                  <button onClick={handleGenerateOCR} disabled={!selectedFile || isProcessing} className="ubuntu-run-btn">
                    {isProcessing ? (
                      <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-white animate-pulse"></span> Analyzing...</span>
                    ) : (
                      <span className="flex items-center gap-2"><Play size={12} fill="currentColor" /> Run Agent</span>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 relative overflow-hidden flex flex-row">
                {/* FIGMA-STYLE CANVAS */}
                <div
                  ref={viewerRef}
                  className="flex-1 relative overflow-hidden"
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  style={{
                    cursor: isCtrlPressed ? (isDragging.current ? 'grabbing' : 'grab') : 'auto',
                    touchAction: isCtrlPressed ? 'none' : 'auto'
                  }}
                >
                  {selectedFile ? (
                    <div
                      className="absolute top-1/2 left-1/2"
                      style={{
                        transform: `translate(calc(-50% + ${transform.x}px), calc(-50% + ${transform.y}px)) scale(${transform.scale})`,
                        visibility: imageLoaded ? 'visible' : 'hidden'
                      }}
                    >
                      <img
                        src={selectedFile.url}
                        alt="Target"
                        onLoad={handleImageLoad}
                        className="max-w-none shadow-xl border border-ubuntu-border rounded-sm pointer-events-none bg-white relative z-0"
                        draggable="false"
                      />

                      {ocrBlocks.length > 0 && (
                        <div className="absolute inset-0 z-10" onMouseDown={(e) => { if (!isCtrlPressed) e.stopPropagation(); }}>
                          {ocrBlocks.map((block, idx) => (
                            <span
                              key={idx}
                              title={block.text}
                              className="absolute text-transparent selection:bg-ubuntu-accent/50 cursor-text"
                              style={{
                                left: `${block.x}px`, top: `${block.y}px`, width: `${block.w}px`, height: `${block.h}px`,
                                fontSize: `${block.h * 0.85}px`, lineHeight: `${block.h}px`,
                                whiteSpace: 'nowrap', overflow: 'hidden', display: 'flex', alignItems: 'center',
                                userSelect: isCtrlPressed ? 'none' : 'text', transformOrigin: 'left top'
                              }}
                            >
                              {block.text}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-ubuntu-text-light pointer-events-none">
                      <Layers size={48} strokeWidth={1} className="mb-4 text-ubuntu-text-muted" />
                      <span className="text-sm tracking-widest uppercase">Select Data Source</span>
                    </div>
                  )}
                </div>

                {/* RESPONSIVE 50VW OUTPUT STREAM SLIDE PANEL (Strictly controlled by Gemini Mode) */}
                <div
                  className={`h-full bg-white border-l border-ubuntu-border shadow-2xl flex flex-col transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] z-40 absolute right-0 top-0 bottom-0 ${showOutputPanel ? 'translate-x-0 w-[50vw]' : 'translate-x-[100%] w-[50vw]'}`}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <div className="h-14 border-b border-ubuntu-border flex items-center justify-between px-5 shrink-0 bg-ubuntu-bg/80">
                    <div className="flex items-center gap-2 text-[11px] tracking-widest uppercase text-ubuntu-text-muted font-bold">
                      <span className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-ubuntu-accent animate-pulse' : 'bg-ubuntu-text-muted'}`}></span>
                      OCR Output Stream
                    </div>
                    <div className="flex items-center gap-3">
                      <button onClick={handleCopyText} disabled={!ocrText || isProcessing} className="text-ubuntu-text-light hover:text-ubuntu-accent transition-colors disabled:opacity-30" title="Copy to Clipboard">
                        {isCopied ? <Check size={16} className="text-green-500" /> : <Copy size={16} />}
                      </button>
                      <div className="w-px h-5 bg-ubuntu-border"></div>
                      <button onClick={() => setShowOutputPanel(false)} className="text-ubuntu-text-light hover:text-ubuntu-text-main transition-colors" title="Close Panel">
                        <X size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-8 ubuntu-scrollbar cursor-auto">
                    {ocrText ? (
                      <div className="ubuntu-prose relative z-0 text-[13px]">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {ocrText}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <div className="text-ubuntu-text-light flex flex-col items-center justify-center h-full text-center relative z-0">
                        <Terminal size={32} strokeWidth={1.5} className="mb-4 opacity-50" />
                        <span className="text-[11px] tracking-widest uppercase opacity-70">
                          Agent Idle<br />Waiting for Execution
                        </span>
                      </div>
                    )}
                  </div>
                </div>

              </div>
            </div>
          </>
        )}
      </main >
    </div>
  );
};

export default VirtualOCR;