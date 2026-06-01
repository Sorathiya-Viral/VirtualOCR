/**
 * @module VirtualOCR_Frontend
 * @version 2.6.0 Enterprise
 * @description Primary React interface. Features Figma-style canvas manipulation 
 * (Ctrl-restricted), interactive OCR text overlay, and Book-Shelf module loading.
 * @performance Implements AbortControllers for API race-conditions and useMemo for canvas rendering.
 * @security React inherently escapes variables placed in the DOM, neutralizing XSS.
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
    PanelLeftClose, PanelLeft, Terminal, DatabaseSearch, Play,
    ChevronLeft, ChevronRight, X, Copy, Check, Library, CloudAlert
} from 'lucide-react';
import './App.css';

const VirtualOCR = () => {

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
            } catch (err) { setErrorMsg("Gateway offline !"); }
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
    }, []);

    // Auto-scroll sidebar thumbnails
    useEffect(() => {
        if (selectedFile && thumbnailRefs.current[selectedFile.name]) {
            thumbnailRefs.current[selectedFile.name].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [selectedFile]);

    // --- 5. OCR Execution Pipeline ---
    /**
     * @function handleGenerateOCR
     * @description Dispatches the active image to the selected inference engine (Local or AI).
     */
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

    /**
     * @function handleCopyText
     * @description Copies the current Markdown string to the system clipboard.
     */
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

    // --- MEMOIZED SVG TEXT OVERLAY ---
    // Performance Optimization: Prevents the heavily-populated DOM nodes from re-rendering
    // hundreds of times per second while the user is simply dragging the canvas layout.
    const memoizedSvgOverlay = useMemo(() => {
        if (ocrBlocks.length === 0) return null;
        return (
            <div
                className="absolute inset-0 z-10 select-none"
                onMouseDown={(e) => { if (!isCtrlPressed) e.stopPropagation(); }}
            >
                <svg className="w-full h-full" style={{ pointerEvents: 'none' }}>
                    {ocrBlocks.map((block, idx) => (
                        <text
                            key={idx}
                            x={block.x}
                            y={block.y}
                            textLength={block.w}
                            lengthAdjust="spacingAndGlyphs"
                            dominantBaseline="hanging"
                            fill="transparent"
                            className="selection:bg-ubuntu-accent/50 cursor-text"
                            style={{
                                fontFamily: 'system-ui, -apple-system, sans-serif',
                                fontSize: `${block.h * 0.85}px`,
                                pointerEvents: 'auto',
                                userSelect: isCtrlPressed ? 'none' : 'text',
                            }}
                        >
                            {block.text + " "}
                            <title>{block.text}</title>
                        </text>
                    ))}
                </svg>
            </div>
        );
    }, [ocrBlocks, isCtrlPressed]);

    return (
        <main className="app-main relative">
            <aside className={`app-sidebar ${isSidebarOpen ? 'w-[280px]' : 'w-0 border-r-0'}`}>
                {/* DYNAMIC BOOK-SHELF WIDGET */}
                <div className="p-5 pb-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest font-bold">
                    <Library size={16} className="text-ubuntu-accent" /> Book-Shelf Workspace
                </div>
                <div className="px-5 py-2 mb-4 grid grid-cols-1 gap-2">
                    {modules.length === 0 && <div className="p-4 border border-dashed border-ubuntu-border rounded text-ubuntu-accent text-[12px] text-center bg-ubuntu-accent/10 flex flex-row items-center justify-center gap-2">
                        <CloudAlert size={20} className="text-ubuntu-accent" />
                        <span className="text-[12px] text-ubuntu-accent uppercase tracking-widest">
                            No modules found !
                        </span>
                    </div>}
                    {modules.map(mod => (
                        <button
                            key={mod}
                            title={mod}
                            onClick={() => setSelectedModule(mod)}
                            className={`px-2 py-1 text-left rounded border transition-all duration-200 overflow-hidden ${selectedModule === mod
                                ? 'border-ubuntu-accent/40 bg-ubuntu-accent/10 text-ubuntu-accent font-bold'
                                : 'border-ubuntu-border bg-white text-ubuntu-text-muted hover:bg-ubuntu-bg'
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
                        <div className="p-4 border border-dashed border-ubuntu-border rounded text-ubuntu-accent text-[12px] text-center uppercase tracking-widest bg-ubuntu-accent/10 flex flex-row items-center justify-center gap-2">
                            <CloudAlert size={20} className="text-ubuntu-accent" />
                            {errorMsg || "Directory empty or unreadable !"}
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
                                {/* Render Memoized SVG Overlay */}
                                {memoizedSvgOverlay}
                            </div>
                        ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-ubuntu-text-light pointer-events-none">
                                <CloudAlert size={48} strokeWidth={1} className="mb-4 text-ubuntu-text-muted" />
                                <span className="text-sm tracking-widest uppercase text-ubuntu-accent">No Data Available</span>
                            </div>
                        )}
                    </div>

                    {/* RESPONSIVE 50VW OUTPUT STREAM SLIDE PANEL */}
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
        </main >
    );
};

export default VirtualOCR;