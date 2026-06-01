/**
 * @module VirtualOCR_Suite
 * @version 3.0.0 Enterprise
 * @description Master Frontend Orchestrator. Handles react-router-dom routing between 
 * the interactive OCR Workspace, Native PDF Reader, and System Manual.
 */

import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import brandImage from './logo512-trans.png';
import { Clock, Info, ArrowLeft, Zap, Server, Layers, Lock, Cpu, Code2, Library, Terminal, ShieldCheck, BookOpen } from 'lucide-react';
import './App.css';

// Import specialized enterprise modules
import VirtualOCR from './VirtualOCR';
import PdfReader from './PdfReader';

// ==========================================
// 1. SYSTEM MANUAL (ABOUT US) COMPONENT
// ==========================================
/**
 * @component AboutUsView
 * @description Static documentation component outlining the Zero-Trust philosophy, 
 * Core Architecture, and OWASP mitigation strategies employed by the suite.
 */
const AboutUsView = () => {
  return (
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
  );
};

// ==========================================
// 2. GLOBAL HEADER COMPONENT
// ==========================================
/**
 * @component GlobalHeader
 * @description Persistent top navigation bar containing branding, routing toggles, 
 * and an active system clock.
 */
const GlobalHeader = () => {
  const location = useLocation();
  const [currentTime, setCurrentTime] = useState(new Date());

  // Clock Synchronization Effect
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Formatters: Adheres strictly to the 12-Hour AM/PM requirement
  const formatTime = (date) => date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  const formatIndianDate = (date) => `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;

  return (
    <header className="app-header relative z-50">
      <div className="flex flex-row items-center justify-center gap-1 h-24">
        <img src={brandImage} alt="VirtualOCR Logo" height={48} width={48} />
        <div className="flex flex-col items-start">
          <div className="text-[15px] font-bold text-white tracking-widest uppercase">
            Virtual<span className="text-ubuntu-accent">OCR</span>
          </div>
          <div className="text-[12px] text-ubuntu-text-light tracking-widest uppercase">
            v3.0.0 Enterprise Suite
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 justify-end h-16">

        {/* SECURE SYSTEM CLOCK */}
        <div className="text-[12px] font-mono text-ubuntu-accent bg-ubuntu-text-muted/50 px-4 py-1.5 rounded-full border border-ubuntu-text-muted flex items-center gap-3 backdrop-blur-sm shadow-inner md:flex mr-2">
          <Clock size={14} />
          <span className="font-medium tracking-widest">{formatIndianDate(currentTime)}</span>
          <span className="text-ubuntu-text-muted">|</span>
          <span className="font-medium tracking-widest">{formatTime(currentTime)}</span>
        </div>

        {/* SYSTEM MANUAL TOGGLE */}
        <Link
          to={location.pathname === '/about' ? '/' : '/about'}
          className="text-[12px] font-normal uppercase tracking-widest transition-colors flex items-center gap-2 text-ubuntu-text-light"
          title={location.pathname === '/about' ? 'Back to Workspace' : 'System Manual'}
        >
          <div className="flex items-center justify-center">
            <div className="rounded-2xl p-0 w-7 h-7 flex items-center justify-center bg-ubuntu-text-muted/50 border border-ubuntu-text-muted shadow-sm backdrop-blur-md hover:text-ubuntu-accent transition-colors">
              {location.pathname === '/about' ? <ArrowLeft size={16} /> : <Info size={16} />}
            </div>
          </div>
        </Link>

        {/* PDF READER TOGGLE */}
        <Link
          to={location.pathname === '/reader' ? '/' : '/reader'}
          className="text-[12px] font-normal uppercase tracking-widest transition-colors flex items-center gap-2 text-ubuntu-text-light"
          title={location.pathname === '/reader' ? 'Back to Workspace' : 'Virtual PDF Reader'}
        >
          <div className="flex items-center justify-center">
            <div className="rounded-2xl p-0 w-7 h-7 flex items-center justify-center bg-ubuntu-text-muted/50 border border-ubuntu-text-muted shadow-sm backdrop-blur-md hover:text-ubuntu-accent transition-colors">
              {location.pathname === '/reader' ? <ArrowLeft size={16} /> : <BookOpen size={16} />}
            </div>
          </div>
        </Link>

      </div>
    </header>
  );
};

// ==========================================
// 3. MASTER ROUTER
// ==========================================
/**
 * @component App
 * @description Root application wrapper initializing the React Router context.
 */
export default function App() {
  return (
    <Router>
      <div className="flex flex-col text-ubuntu-text-main bg-ubuntu-bg h-screen min-w-[1200px]">
        <GlobalHeader />

        {/* ROUTING INJECTOR */}
        <Routes>
          <Route path="/" element={<VirtualOCR />} />
          <Route path="/reader" element={<PdfReader />} />
          <Route path="/about" element={<AboutUsView />} />
        </Routes>

      </div>
    </Router>
  );
}