/**
 * @module VirtualOCR_Frontend
 * @description Primary React interface. Features Figma-style canvas manipulation 
 * (Ctrl-restricted), interactive OCR text overlay, and secure Markdown rendering.
 * * @security_posture
 * - OWASP A03: Injection - React inherently escapes variables placed in the DOM, neutralizing XSS.
 * - OWASP A07: Identification and Authentication Failures - Frontend state is strictly localized.
 * - Content Security Policy (CSP): Prepared for strict CSP deployment.
 */

import React, { useState, useEffect, useRef } from 'react';
import brandImage from './logo512-trans.png';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PanelLeftClose, PanelLeft, Terminal, Database, DatabaseSearch, Play, Layers, ChevronLeft, ChevronRight, X, Copy, Check, Clock } from 'lucide-react';
import './App.css';

const VirtualOCR = () => {
  // --- Application State ---
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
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
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const viewerRef = useRef(null);
  const thumbnailRefs = useRef({});

  // Initialize System Clock (12 Hour AM/PM Format)
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (date) => {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  };

  // Global Modifier Key Tracking (Ctrl / Cmd for Canvas panning/zooming)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Control' || e.key === 'Meta') setIsCtrlPressed(true);
    };
    const handleKeyUp = (e) => {
      if (e.key === 'Control' || e.key === 'Meta') setIsCtrlPressed(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Initialization Boot
  useEffect(() => {
    fetchFiles();
  }, []);

  // Context Switch Cleanup (Prevents data leakage between document views)
  useEffect(() => {
    setTransform({ x: 0, y: 0, scale: 1 });
    setShowOutputPanel(false);
    setOcrText("");
    setOcrBlocks([]);
  }, [selectedFile]);

  // Figma-Style Zoom Handling (Restricted to Ctrl/Cmd to protect text selection)
  useEffect(() => {
    const viewer = viewerRef.current;
    const handleNativeWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;

      e.preventDefault();
      const scaleAmount = -e.deltaY * 0.001; // Micro-smooth zooming
      setTransform(prev => {
        const newScale = Math.min(Math.max(0.1, prev.scale + scaleAmount), 5);
        return { ...prev, scale: newScale };
      });
    };
    if (viewer) viewer.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => { if (viewer) viewer.removeEventListener('wheel', handleNativeWheel); };
  }, []);

  // Auto-scroll sidebar to active thumbnail
  useEffect(() => {
    if (selectedFile && thumbnailRefs.current[selectedFile.name]) {
      thumbnailRefs.current[selectedFile.name].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedFile]);

  /**
   * Fetches the sanitized file list from the Node gateway.
   */
  const fetchFiles = async () => {
    try {
      const res = await fetch('http://localhost:5000/api/files');
      const data = await res.json();
      if (data.files && data.files.length > 0) {
        setFiles(data.files);
        setSelectedFile(data.files[0]);
      } else {
        setErrorMsg("No images detected in /scans directory.");
      }
    } catch (err) {
      setErrorMsg("Orchestrator offline. Check Node server connection.");
    }
  };

  /**
   * Constructs FormData and executes the OCR route securely.
   */
  const handleGenerateOCR = async () => {
    if (!selectedFile) return;

    if (ocrMode === 'ai') setShowOutputPanel(true);
    else setShowOutputPanel(false);

    setIsProcessing(true);
    setOcrText(`> Initializing ${ocrMode.toUpperCase()} Agent...\n> Analyzing data structure...`);
    setOcrBlocks([]);

    try {
      const imageRes = await fetch(selectedFile.url);
      const blob = await imageRes.blob();
      const fileObj = new File([blob], selectedFile.name, { type: blob.type });

      const formData = new FormData();
      formData.append('image', fileObj);

      const endpoint = ocrMode === 'local' ? '/api/ocr/local' : '/api/ocr/ai';
      const response = await fetch(`http://localhost:5000${endpoint}`, {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      setOcrText(data.text || "NO_DATA_EXTRACTED");
      setOcrBlocks(data.blocks || []);
    } catch (error) {
      setOcrText(`[FATAL_ERROR]: Connection refused to inference engine.`);
      if (ocrMode === 'ai') setShowOutputPanel(true);
    } finally {
      setIsProcessing(false);
    }
  };

  // Modern Clipboard API integration
  const handleCopyText = () => {
    if (!ocrText) return;
    navigator.clipboard.writeText(ocrText);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // Dynamic Image Bounds Calculation
  const handleImageLoad = (e) => {
    const img = e.target;
    const container = viewerRef.current;
    if (!container) return;
    const scaleX = (container.clientWidth - 64) / img.naturalWidth;
    const scaleY = (container.clientHeight - 64) / img.naturalHeight;
    setTransform({ x: 0, y: 0, scale: Math.min(scaleX, scaleY, 1) });
  };

  // --- Canvas Pan Handlers (Ctrl-Restricted) ---
  const handleMouseDown = (e) => {
    if (!isCtrlPressed) return;
    isDragging.current = true;
    dragStart.current = { x: e.clientX - transform.x, y: e.clientY - transform.y };
  };

  const handleMouseMove = (e) => {
    if (!isDragging.current || !isCtrlPressed) return;
    setTransform(prev => ({
      ...prev,
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y
    }));
  };

  const handleMouseUp = () => isDragging.current = false;

  // Pagination Logic
  const currentIndex = files.findIndex(f => f.name === selectedFile?.name);
  const hasNext = currentIndex < files.length - 1 && currentIndex !== -1;
  const hasPrev = currentIndex > 0;
  const goNext = () => { if (hasNext) setSelectedFile(files[currentIndex + 1]); };
  const goPrev = () => { if (hasPrev) setSelectedFile(files[currentIndex - 1]); };

  return (
    // HARD FLOOR RESPONSIVENESS: Locks the app at 1200x768 and delegates scrolling to the browser
    <div className="flex flex-col text-ubuntu-text-main bg-ubuntu-bg h-screen min-w-[1200px] min-h-[768px]">

      {/* SECURE HEADER */}
      <header className="app-header relative">

        <div className="flex flex-row items-center justify-center gap-1 h-24">
          <img src={brandImage} alt="VirtualOCR Logo" height={48} width={48} />

          <div className="flex flex-col items-start">
            <div className="text-[15px] font-bold text-white tracking-widest uppercase">
              Virtual<span className="text-ubuntu-accent">OCR</span>
            </div>
            <div className="text-[12px] text-ubuntu-text-light tracking-widest uppercase">
              v2.5.0 Enterprise
            </div>
          </div>
        </div>

        {/* Centered 12-Hour System Clock */}
        <div className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center h-16 pointer-events-none">
          <div className="text-[12px] font-mono text-ubuntu-accent bg-ubuntu-text-main/50 px-4 py-1.5 rounded-full border border-ubuntu-border/10 flex items-center gap-2 shadow-sm backdrop-blur-sm">
            <Clock size={14} />
            <span className="font-medium tracking-widest">{formatTime(currentTime)}</span>
          </div>
        </div>

        <div className="flex flex-col justify-center items-end h-16 text-right">
          <div className="text-[13px] text-white tracking-wider uppercase hidden md:inline-block">
            Sorathiya Viral
          </div>
          <div className="text-[11px] text-ubuntu-accent tracking-wider uppercase hidden md:inline-block">
            Cybersecurity Researcher
          </div>
        </div>
      </header >

      <main className="app-main">
        {/* SIDEBAR EXPLORER */}
        <aside className={`app-sidebar ${isSidebarOpen ? 'w-[280px]' : 'w-0 border-r-0'}`}>

          <div className="p-5 pb-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest font-bold">
            <Database size={14} className="text-ubuntu-accent" /> Workspace Directory
          </div>
          <div className="px-5 py-2 mb-4">
            <div className="text-[11px] text-ubuntu-text-main bg-ubuntu-bg p-3 rounded border border-ubuntu-border shadow-inner break-all">
              /var/www/html/VirtualOCR/server/scans/
            </div>
          </div>

          <div className="px-5 pb-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest mb-2 w-[280px] font-bold">
            <DatabaseSearch size={14} className="text-ubuntu-accent" /> Available Files
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-2 pb-6 ubuntu-scrollbar w-[280px]">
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
                          src={`http://localhost:5000/scans/${file.name}`}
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
          {/* SECURE TOOLBAR CONTROLS */}
          <div className="toolbar">
            <div className="flex items-center gap-4">
              <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="text-ubuntu-text-muted hover:text-ubuntu-accent transition-colors p-1" title="Toggle Sidebar">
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

              <div className="flex items-center gap-3 bg-white p-1.5 px-3 rounded border border-ubuntu-border shadow-sm">
                <button
                  onClick={() => setOcrMode(ocrMode === 'local' ? 'ai' : 'local')}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${ocrMode === 'ai' ? 'bg-ubuntu-accent' : 'bg-ubuntu-text-light'}`}
                >
                  <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-200 ease-in-out ${ocrMode === 'ai' ? 'translate-x-[18px]' : 'translate-x-1'}`} />
                </button>
                <span className={`text-[11px] tracking-widest w-[100px] uppercase transition-colors ${ocrMode === 'ai' ? 'text-ubuntu-accent font-bold' : 'text-ubuntu-text-main'}`}>
                  {ocrMode === 'local' ? 'Local_Engine' : 'Gemini_2.5'}
                </span>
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

          {/* FIGMA-STYLE RENDER SURFACE */}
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
                  transition: isDragging.current ? 'none' : 'transform 0.1s ease-out'
                }}
              >
                <img
                  src={selectedFile.url}
                  alt="Target"
                  onLoad={handleImageLoad}
                  className="max-w-none shadow-xl border border-ubuntu-border rounded-sm pointer-events-none bg-white relative z-0"
                  draggable="false"
                />

                {/* MICRO-PRECISION INVISIBLE TEXT LAYER */}
                {ocrBlocks.length > 0 && (
                  <div
                    className="absolute inset-0 z-10"
                    onMouseDown={(e) => {
                      if (!isCtrlPressed) e.stopPropagation();
                    }}
                  >
                    {ocrBlocks.map((block, idx) => (
                      <span
                        key={idx}
                        title={block.text}
                        className="absolute text-transparent selection:bg-ubuntu-accent/50 cursor-text"
                        style={{
                          left: `${block.x}px`,
                          top: `${block.y}px`,
                          width: `${block.w}px`,
                          height: `${block.h}px`,
                          fontSize: `${block.h * 0.85}px`,
                          lineHeight: `${block.h}px`,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          userSelect: isCtrlPressed ? 'none' : 'text',
                          transformOrigin: 'left top'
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

            {/* AI OUTPUT FLOATING WIDGET (XSS-Protected Markdown Parsing) */}
            <div
              className={`absolute top-4 right-4 bottom-4 w-[450px] rounded-lg shadow-2xl flex flex-col border border-ubuntu-border overflow-hidden bg-white/95 backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] z-50 ${showOutputPanel ? 'translate-x-0 opacity-100' : 'translate-x-[120%] opacity-0 pointer-events-none'}`}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="h-14 border-b border-ubuntu-border flex items-center justify-between px-5 shrink-0 bg-ubuntu-bg/80">
                <div className="flex items-center gap-2 text-[11px] tracking-widest uppercase text-ubuntu-text-muted font-bold">
                  <span className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-ubuntu-accent animate-pulse' : 'bg-ubuntu-border'}`}></span>
                  Output Stream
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

              <div className="flex-1 overflow-y-auto p-5 ubuntu-scrollbar cursor-auto">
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
      </main >
    </div>
  );
};

export default VirtualOCR;