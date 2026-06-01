/**
 * @module PdfReader
 * @description Air-gapped Native Browser PDF Viewer utilizing the VirtualOCR UI aesthetics.
 * @performance Implements AbortController for API fetch cleanup.
 */

import React, { useState, useEffect } from 'react';
import { Library, BookOpen, BookOpenText } from 'lucide-react';

const PdfReader = () => {
    const [pdfs, setPdfs] = useState([]);
    const [selectedPdf, setSelectedPdf] = useState(null);
    const [errorMsg, setErrorMsg] = useState("");

    // --- Data Fetching Lifecycle ---
    useEffect(() => {
        const abortController = new AbortController();

        const fetchPdfs = async () => {
            try {
                const res = await fetch('http://localhost:5000/api/pdfs', {
                    signal: abortController.signal
                });
                const data = await res.json();

                if (data.files && data.files.length > 0) {
                    setPdfs(data.files);
                    // setSelectedPdf(data.files[0]);
                    setSelectedPdf(null); // Start with no PDF selected
                } else {
                    setErrorMsg("No PDFs found in storage.");
                }
            } catch (err) {
                if (err.name !== 'AbortError') {
                    setErrorMsg("Gateway offline.");
                }
            }
        };

        fetchPdfs();

        // Cleanup: Cancels pending network requests if component unmounts
        return () => abortController.abort();
    }, []);

    return (
        <main className="app-main relative h-full">
            {/* SECURE PDF SHELF */}
            <aside className={`app-sidebar w-[256px] flex flex-col`}>
                <div className="p-5 flex items-center gap-2 text-ubuntu-text-muted text-[11px] uppercase tracking-widest font-bold border-b border-ubuntu-border shrink-0">
                    <Library size={16} className="text-ubuntu-accent" /> PDF Shelf
                </div>

                <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-2 ubuntu-scrollbar">
                    {pdfs.length === 0 && (
                        <div className="text-[10px] text-ubuntu-text-light text-center mt-4 border border-dashed border-ubuntu-border p-4 rounded">
                            {errorMsg || "Scanning Volume..."}
                        </div>
                    )}
                    {pdfs.map((pdf, idx) => (
                        <button
                            key={idx}
                            title={pdf.name}
                            onClick={() => setSelectedPdf(pdf)}
                            className={`p-3 text-left rounded border transition-all duration-200 overflow-hidden flex items-center gap-3 ${selectedPdf?.name === pdf.name
                                ? 'border-ubuntu-accent/50 bg-ubuntu-accent/10 text-ubuntu-text-main'
                                : 'border-ubuntu-border bg-white text-ubuntu-text-muted hover:bg-ubuntu-bg'
                                }`}
                        >
                            <BookOpenText size={14} className={`shrink-0 ${selectedPdf?.name === pdf.name ? "text-ubuntu-accent" : "text-ubuntu-text-light"}`} />
                            <span className={`text-[10px] uppercase tracking-wider truncate block w-full ${selectedPdf?.name === pdf.name ? "text-ubuntu-accent" : "text-ubuntu-text-muted"}`}>
                                {pdf.name}
                            </span>
                        </button>
                    ))}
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