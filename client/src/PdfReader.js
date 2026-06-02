/**
 * @module PdfReader
 * @description Air-gapped Native Browser PDF Viewer utilizing a modular directory structure.
 * @performance Implements AbortController for API fetch cleanup and null-state iframe caching to preserve bandwidth.
 */

import React, { useState, useEffect, useRef } from 'react';
import { Library, BookOpen, BookOpenText, DatabaseSearch, CloudAlert, FolderOpen } from 'lucide-react';

const PdfReader = () => {
    // --- Workspace & Module State ---
    const [modules, setModules] = useState([]);
    const [selectedModule, setSelectedModule] = useState("");

    // --- File State ---
    const [pdfs, setPdfs] = useState([]);
    const [selectedPdf, setSelectedPdf] = useState(null);
    const [errorMsg, setErrorMsg] = useState("");

    // --- Performance Controller ---
    const moduleAbortController = useRef(null);

    // --- 1. Workspace Data Fetching (Mount) ---
    useEffect(() => {
        const fetchModules = async () => {
            try {
                const res = await fetch('http://localhost:5000/api/pdf/modules');
                const data = await res.json();
                if (data.modules && data.modules.length > 0) {
                    setModules(data.modules);
                    setSelectedModule(data.modules[0]);
                }
            } catch (err) {
                setErrorMsg("Gateway offline !");
            }
        };
        fetchModules();
    }, []);

    // --- 2. Module File Switcher (Dynamic Load) ---
    useEffect(() => {
        if (!selectedModule) return;

        // Cancel stale requests immediately if user navigates fast
        if (moduleAbortController.current) moduleAbortController.current.abort();
        moduleAbortController.current = new AbortController();

        const fetchPdfs = async () => {
            try {
                const res = await fetch(`http://localhost:5000/api/pdf/files?module=${encodeURIComponent(selectedModule)}`, {
                    signal: moduleAbortController.current.signal
                });
                const data = await res.json();

                if (data.files && data.files.length > 0) {
                    setPdfs(data.files);
                    // OPTIMIZATION STRICT RULE: Do NOT auto-load heavy PDFs into the iframe.
                    // Keep memory footprint low until explicitly invoked by user click.
                    setSelectedPdf(null);
                    setErrorMsg("");
                } else {
                    setPdfs([]);
                    setSelectedPdf(null);
                    setErrorMsg("No PDFs in this module.");
                }
            } catch (err) {
                if (err.name !== 'AbortError') {
                    setPdfs([]);
                    setSelectedPdf(null);
                    setErrorMsg("Failed to read module.");
                }
            }
        };
        fetchPdfs();
    }, [selectedModule]);

    // --- Context Switch Cleanup ---
    useEffect(() => {
        // Double-checks that memory is cleared when modules flip
        setSelectedPdf(null);
    }, [selectedModule]);

    return (
        <main className="app-main relative h-full">
            {/* SECURE DUAL-LIST SIDEBAR */}
            <aside className="app-sidebar w-[280px] flex flex-col shrink-0">

                {/* PART A: DYNAMIC PDF BOOK-SHELF WIDGET */}
                <div className="p-5 pb-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest font-bold">
                    <Library size={16} className="text-ubuntu-accent" /> PDF Shelves
                </div>
                <div className="px-5 py-2 mb-2 grid grid-cols-1 gap-2 border-b border-ubuntu-border pb-6">
                    {modules.length === 0 && (
                        <div className="p-4 border border-dashed border-ubuntu-border rounded text-ubuntu-accent text-[12px] text-center bg-ubuntu-accent/10 flex flex-row items-center justify-center gap-2">
                            <CloudAlert size={20} className="text-ubuntu-accent" />
                            <span className="text-[12px] text-ubuntu-accent uppercase tracking-widest">
                                No directory found !
                            </span>
                        </div>
                    )}
                    {modules.map(mod => (
                        <button
                            key={mod}
                            title={mod}
                            onClick={() => setSelectedModule(mod)}
                            className={`px-2 py-1 text-left rounded border transition-all duration-200 overflow-hidden flex items-center gap-2 ${selectedModule === mod
                                ? 'border-ubuntu-accent/40 bg-ubuntu-accent/10 text-ubuntu-accent font-bold'
                                : 'border-ubuntu-border bg-white text-ubuntu-text-muted hover:bg-ubuntu-bg'
                                }`}
                        >
                            <FolderOpen size={14} className={`shrink-0 ${selectedModule === mod ? "text-ubuntu-accent" : "text-ubuntu-text-light"}`} />
                            <span className="text-[10px] uppercase tracking-widest truncate block w-full font-medium">{mod}</span>
                        </button>
                    ))}
                </div>

                {/* PART B: AVAILABLE PDFS IN MODULE */}
                <div className="px-5 py-2 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest mb-2 font-bold">
                    <DatabaseSearch size={14} className="text-ubuntu-accent" /> Available PDFs
                </div>

                <div className="flex-1 overflow-y-auto px-4 pb-6 pt-0 flex flex-col gap-2 ubuntu-scrollbar">
                    {pdfs.length === 0 ? (
                        <div className="p-4 border border-dashed border-ubuntu-border rounded text-ubuntu-accent text-[12px] text-center uppercase tracking-widest bg-ubuntu-accent/10 flex flex-row items-center justify-center gap-2">
                            <CloudAlert size={20} className="text-ubuntu-accent" />
                            {errorMsg || "Directory empty !"}
                        </div>
                    ) : (
                        pdfs.map((pdf) => (
                            <button
                                key={pdf.name}
                                title={pdf.name}
                                onClick={() => setSelectedPdf(pdf)}
                                className={`shrink-0 px-2 py-1 text-left rounded border transition-all duration-200 overflow-hidden flex items-center gap-3 ${selectedPdf?.name === pdf.name
                                    ? 'border-ubuntu-accent/50 bg-ubuntu-accent/10 text-ubuntu-text-main'
                                    : 'border-ubuntu-border bg-white text-ubuntu-text-muted hover:bg-ubuntu-bg'
                                    }`}
                            >
                                <BookOpenText size={14} className={`shrink-0 ${selectedPdf?.name === pdf.name ? "text-ubuntu-accent" : "text-ubuntu-text-light"}`} />
                                <span className={`text-[10px] uppercase tracking-wider truncate block w-full ${selectedPdf?.name === pdf.name ? "text-ubuntu-accent" : "text-ubuntu-text-muted"}`}>
                                    {pdf.name}
                                </span>
                            </button>
                        ))
                    )}
                </div>
            </aside>

            {/* NATIVE PDF IFRAME ENGINE */}
            <div className="flex-1 flex flex-col bg-[#525659] relative overflow-hidden">
                <div className="flex-1 w-full h-full relative">
                    {selectedPdf ? (
                        <iframe
                            src={selectedPdf.url}
                            className="w-full h-full border-none absolute inset-0"
                            title="VirtualOCR PDF Viewer"
                        />
                    ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-white pointer-events-none bg-ubuntu-bg">
                            <BookOpen size={48} strokeWidth={1} className="mb-4 text-ubuntu-text-muted opacity-50" />
                            <span className="text-sm tracking-widest uppercase text-ubuntu-text-muted opacity-50">Select PDF Source</span>
                        </div>
                    )}
                </div>
            </div>
        </main>
    );
};

export default PdfReader;