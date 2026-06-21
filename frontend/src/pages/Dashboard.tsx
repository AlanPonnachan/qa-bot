import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { api } from "../api";

export default function Dashboard() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const [userInitial, setUserInitial] = useState("U");
  const [fullName, setFullName] = useState("");

  useEffect(() => { 
    fetchProjects(); 
    fetchUser();
  }, []);

  const fetchUser = async () => {
    try {
      const res = await api.get('/auth/me');
      if (res.data && res.data.name) {
        setFullName(res.data.name);
        setUserInitial(res.data.name.charAt(0).toUpperCase());
      }
    } catch (e) {
      console.error("Failed to fetch user profile:", e);
    }
  };

  useEffect(() => { fetchProjects(); }, []);

  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const fetchProjects = async () => {
    try {
      const res = await api.get('/projects');
      setProjects(res.data);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    const res = await api.post('/projects', { name: newProjectName });
    setIsModalOpen(false);
    navigate(`/projects/${res.data.id}`);
  };

  const handleDeleteProject = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    if (confirm("Are you sure you want to permanently delete this project?")) {
      await api.delete(`/projects/${projectId}`);
      fetchProjects();
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 relative overflow-hidden text-slate-800">
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden flex justify-center mix-blend-multiply opacity-60">
        <div className="absolute -top-[20%] -left-[10%] w-[50vw] h-[50vw] bg-purple-200/40 rounded-full blur-[100px] animate-pulse" style={{ animationDuration: '8s' }}></div>
        <div className="absolute top-[40%] -right-[10%] w-[40vw] h-[40vw] bg-pink-200/40 rounded-full blur-[100px] animate-pulse" style={{ animationDuration: '12s', animationDelay: '2s' }}></div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[100]">
          <div className="bg-white rounded-xl p-6 w-96 shadow-2xl">
            <h2 className="text-xl font-extrabold text-purple-700 mb-4">Create New Project</h2>
            <input 
              autoFocus
              className="w-full border border-slate-200 rounded-lg p-3 mb-6 focus:outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
              placeholder="e.g., Q3 Financial Analysis"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-slate-500 hover:bg-slate-100 rounded-lg font-bold">Cancel</button>
              <button onClick={handleCreateProject} className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-bold">Create</button>
            </div>
          </div>
        </div>
      )}

      <nav className="bg-white/70 backdrop-blur-xl fixed top-0 w-full border-b border-slate-200/50 flex justify-between items-center h-16 px-8 z-50">
        <div className="text-xl font-extrabold tracking-tight text-slate-800 flex items-center gap-2">
          <span className="material-symbols-outlined text-purple-600">neurology</span>
          QA Bot
        </div>
        <div ref={profileRef} className="relative">
          <div onClick={() => setIsProfileOpen(!isProfileOpen)} className="h-9 w-9 rounded-full bg-gradient-to-tr from-violet-500 to-indigo-500 flex items-center justify-center text-white font-bold cursor-pointer shadow-md hover:shadow-lg transition-all">
            {userInitial}
          </div>
          
          {isProfileOpen && (
            <div className="absolute right-0 top-full mt-3 w-56 bg-white border border-slate-100 rounded-xl shadow-2xl py-2 z-50">
              <div className="px-4 py-3 border-b border-slate-100 mb-1 bg-slate-50/50">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-0.5">Signed in as</p>
                <p className="text-sm font-bold text-slate-800 truncate">{fullName}</p>
              </div>
              
              <button onClick={() => { logout(); navigate('/auth'); }} className="w-full text-left px-4 py-2.5 text-sm font-medium text-rose-500 hover:bg-rose-50 flex items-center gap-2 transition-colors mt-1">
                <span className="material-symbols-outlined text-[18px]">logout</span> Sign out
              </button>
            </div>
          )}
        </div>
      </nav>

      <main className="mt-16 p-8 min-h-[calc(100vh-64px)] max-w-7xl mx-auto relative z-10">
        <div className="mb-8">
          <h1 className="text-4xl font-extrabold mb-2 text-slate-800">Workspaces</h1>
          <p className="text-slate-500">Manage your intelligent workspaces.</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-purple-400 border-t-transparent rounded-full animate-spin"></div></div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            <article onClick={() => setIsModalOpen(true)} className="bg-purple-50/50 border-2 border-dashed border-purple-200 rounded-xl p-6 flex flex-col items-center justify-center gap-4 hover:border-purple-400 cursor-pointer min-h-[200px] transition-all">
              <div className="h-12 w-12 rounded-full bg-white flex items-center justify-center text-purple-400 mb-2 shadow-sm"><span className="material-symbols-outlined">add</span></div>
              <h3 className="text-lg font-bold text-purple-600">Start New Project</h3>
            </article>

            {projects.map((project) => (
              <article key={project.id} onClick={() => navigate(`/projects/${project.id}`)} className="rounded-xl p-6 flex flex-col gap-4 cursor-pointer bg-white border hover:shadow-xl transition-all relative group">
                {/* NEW DELETE BUTTON */}
                <button 
                  onClick={(e) => handleDeleteProject(e, project.id)}
                  className="absolute top-4 right-4 text-slate-300 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                >
                  <span className="material-symbols-outlined text-[20px]">delete</span>
                </button>

                <div className="flex items-center gap-3 pr-8">
                  <div className="h-10 w-10 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined">folder</span>
                  </div>
                  <h3 className="text-xl font-bold truncate">{project.name}</h3>
                </div>
                <p className="text-slate-500 text-sm">Open workspace to begin analysis.</p>
                <div className="text-xs text-slate-400 font-bold uppercase mt-auto flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px]">schedule</span>
                  {new Date(project.created_at).toLocaleDateString()}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}