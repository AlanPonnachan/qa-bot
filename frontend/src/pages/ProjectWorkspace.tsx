import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "../api";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { 
  Send, Bot, User, FileText, X, Sparkles, ArrowLeft, 
  RefreshCw, UploadCloud, Trash2, AlertCircle, Loader2, Table, FileJson
} from "lucide-react";

export default function ProjectWorkspace() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  
  const [activeSource, setActiveSource] = useState<any | null>(null);
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]);
  const [hasInitializedScope, setHasInitializedScope] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(450); 
  const [deleteConfirm, setDeleteConfirm] = useState({ isOpen: false, docId: "", filename: "" });

  const isDragging = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // We need the raw API URL for the iframe
  const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    isDragging.current = true;
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "col-resize";
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging.current) return;
    const newWidth = window.innerWidth - e.clientX;
    if (newWidth > 300 && newWidth < 800) setPreviewWidth(newWidth);
  };

  const handleMouseUp = () => {
    isDragging.current = false;
    document.removeEventListener("mousemove", handleMouseMove);
    document.removeEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "default";
  };

  useEffect(() => {
    fetchDocs();
    fetchMessages(); // FIX: Fetch history on load!
    const interval = setInterval(() => fetchDocs(), 5000);
    return () => clearInterval(interval);
  }, [id]);

  const fetchDocs = async () => {
    try {
      const res = await api.get(`/projects/${id}/documents`);
      const fetchedDocs = res.data;
      setDocuments(fetchedDocs);

      setSelectedDocs(prevSelected => {
        const readyNow = fetchedDocs.filter((d: any) => d.status === 'READY');
        if (!hasInitializedScope && readyNow.length > 0) {
          setHasInitializedScope(true);
          return readyNow.map((d: any) => d.id);
        }
        return prevSelected;
      });
    } catch (e) {
      console.error("Fetch docs error", e);
    }
  };

  const fetchMessages = async () => {
    try {
      const res = await api.get(`/projects/${id}/messages`);
      const parsedMessages = res.data.map((m: any) => {
        let citedSources = [];
        if (m.sources_json) {
          try {
            const parsed = JSON.parse(m.sources_json);
            const allSources = parsed.all_sources || [];
            const citedIds = parsed.cited_ids || [];
            citedSources = allSources.filter((s: any) => citedIds.includes(s.id));
          } catch (e) {}
        }
        return { ...m, citedSources };
      });
      setMessages(parsedMessages);
    } catch (e) {
      console.error("Fetch messages error", e);
    }
  };

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setIsUploading(true);

    try {
      const uploadPromises = Array.from(files).map(async (file) => {
        const formData = new FormData();
        formData.append("file", file);
        return api.post(`/projects/${id}/documents`, formData, { headers: { 'Content-Type': 'multipart/form-data' }});
      });
      await Promise.all(uploadPromises);
      fetchDocs(); 
    } catch (e: any) {
      alert(`Error: ${e.response?.data?.detail || e.message}`);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const executeDeleteDocument = async () => {
    if (!deleteConfirm.docId) return;
    try {
      await api.delete(`/projects/${id}/documents/${deleteConfirm.docId}`);
      fetchDocs();
    } catch (e) {} finally {
      setDeleteConfirm({ isOpen: false, docId: "", filename: "" });
    }
  };

  const handleSearch = async () => {
    if (!query.trim()) return;
    const userMsg = { role: 'user', content: query };
    setMessages(prev => [...prev, userMsg]);
    setQuery("");
    setLoading(true);
    setActiveSource(null); 

    try {
      const res = await api.post(`/projects/${id}/chat`, { 
        message: userMsg.content,
        document_ids: selectedDocs.length > 0 ? selectedDocs : undefined
      });

      const citedIds = res.data.cited_ids || [];
      const allSources = res.data.all_sources || [];
      const citedSources = allSources.filter((s:any) => citedIds.includes(s.id));

      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: res.data.reply, 
        citedSources: citedSources
      }]);
      
      if (citedSources.length > 0) setActiveSource(citedSources[0]);

    } catch (err: any) {
      setMessages(prev => [...prev, { role: 'assistant', content: "**Error:** " + (err.response?.data?.detail || "Connection failed") }]);
    } finally {
      setLoading(false);
    }
  };

  const MarkdownContent = ({ content }: { content: string }) => (
    <div className="prose prose-sm max-w-none">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
        {content || "Generating..."}
      </ReactMarkdown>
    </div>
  );

  return (
    <div className="flex h-screen text-slate-800 overflow-hidden bg-slate-50 relative">
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden flex justify-center mix-blend-multiply opacity-60">
        <div className="absolute -top-[20%] -left-[10%] w-[50vw] h-[50vw] bg-indigo-200/40 rounded-full blur-[100px] animate-pulse"></div>
        <div className="absolute top-[40%] -right-[10%] w-[40vw] h-[40vw] bg-emerald-200/30 rounded-full blur-[100px] animate-pulse"></div>
      </div>

      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[100]">
          <div className="bg-white rounded-xl p-6 w-96 shadow-2xl">
            <div className="flex items-center gap-3 mb-4 text-rose-500">
              <AlertCircle size={24} />
              <h2 className="text-xl font-bold text-slate-900">Delete Document?</h2>
            </div>
            <p className="text-slate-600 mb-6">
              Are you sure you want to delete <span className="font-semibold text-slate-800">{deleteConfirm.filename}</span>?
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteConfirm({isOpen: false, docId: "", filename: ""})} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg font-medium transition-colors">Cancel</button>
              <button onClick={executeDeleteDocument} className="px-4 py-2 bg-rose-500 text-white rounded-lg hover:bg-rose-600 font-medium transition-colors shadow-sm">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* LEFT SIDEBAR */}
      <div className="w-72 bg-white/60 backdrop-blur-2xl border-r border-slate-200 flex flex-col shrink-0 z-40">
        <div className="p-5 border-b border-slate-200">
          <button onClick={() => navigate("/")} className="flex items-center gap-2 text-slate-500 hover:text-violet-500 transition-colors text-sm font-medium mb-6">
            <ArrowLeft size={16} /> Back to Hub
          </button>
          <h1 className="text-xl font-bold mb-6 flex items-center gap-2 text-violet-500">
            <Bot className="w-7 h-7" /> QA Bot
          </h1>

          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-slate-800 text-sm">Documents</h3>
            {documents.filter(d => d.status === 'READY').length > 0 && (
              <div className="flex gap-2">
                <button onClick={() => setSelectedDocs(documents.filter(d => d.status === "READY").map(d => d.id))} className="text-[10px] font-bold text-violet-500 hover:underline uppercase tracking-wider">All</button>
                <button onClick={() => setSelectedDocs([])} className="text-[10px] font-bold text-slate-400 hover:underline uppercase tracking-wider">Clear</button>
              </div>
            )}
          </div>
          
          <input 
            type="file" 
            accept=".pdf,.xlsx,.xls,.csv,.docx,.md,.png,.jpg,.jpeg,.webp" 
            multiple 
            ref={fileInputRef} 
            className="hidden" 
            onChange={handleFileUpload} 
          />
          
          <button 
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="w-full bg-gradient-to-r from-violet-400 to-indigo-400 text-white py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 hover:from-violet-500 hover:to-indigo-500 transition-all text-sm font-semibold shadow-sm hover:shadow-md disabled:opacity-50"
          >
            {isUploading ? <RefreshCw size={18} className="animate-spin" /> : <UploadCloud size={18} />}
            {isUploading ? "Uploading..." : "Upload File"}
          </button>
          <p className="text-[10px] text-slate-400 text-center mt-2 font-medium">
            Supported: PDF, Excel, Word, MD, Images<br/>
            (Max 20MB, up to 200 pages)
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-2">
          {documents.map((doc) => {
            const isReady = doc.status === 'READY';
            const isSelected = selectedDocs.includes(doc.id);
            
            return (
              <div 
                key={doc.id} 
                onClick={() => { if (isReady) setSelectedDocs(isSelected ? selectedDocs.filter(id => id !== doc.id) : [...selectedDocs, doc.id]); }}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg border shadow-sm group transition-all ${
                  isReady ? 'cursor-pointer hover:border-violet-200' : 'bg-slate-50 border-slate-200'
                } ${isReady && !isSelected ? 'bg-slate-50 border-slate-100 opacity-60 hover:opacity-100' : 'bg-white border-slate-200'}`}
              >
                <div className="flex items-center gap-2 overflow-hidden">
                  {isReady ? (
                    <input type="checkbox" checked={isSelected} readOnly className="shrink-0 w-3.5 h-3.5 text-violet-500 accent-violet-500" />
                  ) : (
                    <span className={`shrink-0 ${doc.status === 'FAILED' ? 'text-rose-400' : 'text-sky-400 animate-spin'}`}>
                      {doc.status === 'FAILED' ? <AlertCircle size={14} /> : <RefreshCw size={14} />}
                    </span>
                  )}
                  <span className={`text-xs font-semibold truncate ${!isReady ? 'text-slate-400' : 'text-slate-700'}`}>{doc.filename}</span>
                </div>
                <button 
                  onClick={(e) => { 
                    e.stopPropagation(); 
                    setDeleteConfirm({ isOpen: true, docId: doc.id, filename: doc.filename }); 
                  }} 
                  className="text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 size={14}/>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* CENTER PANEL */}
      <div className="flex-1 flex flex-col min-w-0 bg-white/40 backdrop-blur-xl relative z-10">
        <div className="flex-1 overflow-y-auto p-6 space-y-8 scroll-smooth" ref={scrollRef}>
          
          {messages.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center w-full px-8 animate-in fade-in h-full min-h-[500px]">
              <div className="text-center mb-12 flex flex-col items-center">
                <div className="p-3 bg-violet-50 rounded-2xl mb-5 border border-violet-100 text-violet-500 animate-bounce">
                  <Bot size={28} />
                </div>
                <h2 className="text-3xl font-extrabold text-slate-800 tracking-tight mb-4">
                  Welcome to <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-500 to-indigo-400">QA Bot</span>
                </h2>
                <p className="text-slate-500 font-medium">Upload files and select them in the sidebar to contextually ground the AI.</p>
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div key={idx} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.role === 'assistant' && (
                <div className="w-10 h-10 rounded-xl bg-slate-100 border text-violet-500 flex items-center justify-center shrink-0 mt-1 shadow-sm"><Bot size={22}/></div>
              )}
              <div className={`max-w-[85%] space-y-2`}>
                <div className={`p-5 shadow-sm text-[15px] ${msg.role === 'user' ? 'bg-gradient-to-r from-violet-400 to-indigo-400 text-white rounded-2xl rounded-tr-sm' : 'bg-white border border-slate-200 rounded-2xl rounded-tl-sm'}`}>
                   <MarkdownContent content={msg.content} />
                </div>

                {msg.role === 'assistant' && msg.citedSources && msg.citedSources.length > 0 && (
                  <div className="pl-2 pt-2">
                    <p className="text-xs font-bold text-slate-500 mb-2 uppercase flex items-center gap-1.5"><FileText size={14} className="text-violet-500"/> Sources Used</p>
                    <div className="flex flex-wrap gap-2">
                      {msg.citedSources.map((src: any, i: number) => (
                        <button key={i} onClick={() => setActiveSource(src)} className={`flex items-center gap-1.5 rounded-lg border text-xs px-3 py-1.5 ${activeSource?.id === src.id ? 'bg-violet-500 text-white border-violet-500' : 'bg-violet-50 text-violet-600 border-violet-200 hover:bg-violet-100'}`}>
                          <FileText size={14}/> [{src.id}] {src.filename}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {msg.role === 'user' && (
                <div className="w-10 h-10 rounded-xl bg-slate-200 flex items-center justify-center shrink-0 mt-1"><User size={22} className="text-slate-600"/></div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex gap-4 items-start pl-2 animate-in fade-in">
              <div className="w-10 h-10 rounded-xl bg-slate-100 border flex items-center justify-center shrink-0"><Loader2 size={22} className="text-violet-500 animate-spin"/></div>
            </div>
          )}
        </div>

        <div className="p-4 bg-white/40 backdrop-blur-xl border-t border-slate-200">
          <div className="relative max-w-4xl mx-auto flex items-end gap-2">
            <textarea 
              className="w-full pl-5 pr-14 py-4 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-violet-300 outline-none resize-none max-h-32 text-slate-900"
              placeholder="Ask a question..."
              rows={1}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSearch(); } }}
              disabled={loading}
            />
            <button 
              onClick={handleSearch} 
              disabled={loading || !query.trim()} 
              className="absolute right-3 bottom-3 p-2.5 bg-gradient-to-r from-violet-400 to-indigo-400 text-white rounded-xl disabled:opacity-50 shadow-md"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* ================= RICH SOURCE VIEWER PANEL ================= */}
      {activeSource && (
        <div className="flex flex-col bg-slate-50 border-l border-slate-200 shadow-2xl z-50 shrink-0 relative" style={{ width: previewWidth }}>
          <div onMouseDown={handleMouseDown} className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-violet-300 z-50 flex items-center justify-center">
            <div className="h-8 w-1 bg-slate-300 rounded-full" />
          </div>

          <div className="p-4 bg-white border-b flex justify-between items-center shadow-sm pl-6">
             <div className="flex items-center gap-2 font-semibold text-sm text-slate-800"><Sparkles size={18} className="text-violet-500"/> Context Preview</div>
             <button onClick={() => setActiveSource(null)} className="p-1 hover:bg-slate-100 text-slate-400"><X size={20}/></button>
          </div>
          
          <div className="flex-1 overflow-y-auto bg-white">
            
            {/* 1. PDF Viewer */}
            {activeSource.type === 'pdf' && (
              <div className="h-full flex flex-col">
                <div className="bg-slate-50 p-3 border-b text-xs flex justify-between items-center px-6">
                   <span className="text-slate-600"><span className="font-bold text-slate-800">File:</span> {activeSource.filename}</span>
                   <span className="bg-rose-50 text-rose-600 px-2.5 py-1 rounded-md font-bold">Page {activeSource.page}</span>
                </div>
                <iframe 
                  src={`${API_BASE_URL}/documents/${activeSource.document_id}/view?token=${localStorage.getItem('token')}#page=${activeSource.page || 1}`}
                  className="w-full flex-1 bg-slate-200"
                  title="PDF Viewer"
                />
              </div>
            )}

            {/* 2. Excel Viewer */}
            {activeSource.type === 'excel' && (
              <div className="p-6">
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 p-4 border-b flex justify-between items-center">
                     <span className="font-mono text-slate-700 font-bold flex items-center gap-2">
                       <Table size={16} className="text-emerald-500"/> Data Match
                     </span>
                  </div>
                  <table className="w-full text-sm text-left">
                    <tbody className="divide-y divide-slate-100">
                      {activeSource.content?.split('\n').map((line: string, i: number) => {
                        const parts = line.split('|');
                        if (parts.length < 2) return null;
                        return (
                          <tr key={i} className="hover:bg-sky-50/50 transition-colors">
                            {parts.map((p, idx) => (
                              <td key={idx} className="p-4 font-semibold text-slate-600 bg-slate-50/50 align-top">{p.trim()}</td>
                            ))}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 3. Image Viewer */}
            {activeSource.type === 'image' && (
              <div className="h-full flex flex-col bg-slate-100">
                 <div className="bg-slate-50 p-4 border-b flex justify-between items-center shadow-sm">
                    <span className="font-mono text-slate-700 font-bold flex items-center gap-2">
                       <Sparkles size={16} className="text-violet-500"/> {activeSource.filename}
                    </span>
                    {activeSource.page > 1 && <span className="bg-violet-100 text-violet-700 px-2 py-1 rounded text-xs font-bold">Page {activeSource.page}</span>}
                 </div>
                 <div className="p-6 flex-1 overflow-y-auto flex flex-col items-center">
                   <img 
                     src={`${API_BASE_URL}/documents/${activeSource.document_id}/view?token=${localStorage.getItem('token')}`} 
                     className="max-w-full rounded shadow-md border bg-white mb-6" 
                     alt="source"
                   />
                   <div className="bg-white p-5 rounded-xl border shadow-sm w-full text-sm">
                      <h4 className="font-bold text-violet-600 mb-3 flex items-center gap-2">
                         <Bot size={18}/> AI Vision Analysis
                      </h4>
                      <MarkdownContent content={activeSource.content} />
                   </div>
                 </div>
              </div>
            )}

            {/* 4. Text/Doc Viewer */}
            {(activeSource.type === 'doc' || !['pdf', 'excel'].includes(activeSource.type)) && (
               <div className="p-8">
                 <div className="flex flex-col gap-4 border-b pb-6 mb-6">
                    <h3 className="font-bold text-2xl text-slate-900 flex items-center gap-3">
                      <FileJson size={28} className="text-orange-400"/>
                      {activeSource.filename || "Document Segment"}
                    </h3>
                    {activeSource.page && <span className="bg-orange-100 text-orange-700 w-fit px-2 py-1 rounded text-xs font-bold">Page {activeSource.page}</span>}
                 </div>
                 <div className="text-[15px]">
                   <MarkdownContent content={activeSource.content} />
                 </div>
               </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
}