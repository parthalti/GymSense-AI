import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Activity, ArrowUpRight, Bell, Camera, Check, ChevronDown, CircleHelp,
  Clock3, Dumbbell, Flame, LayoutDashboard, LogOut, Menu, Plus, Settings,
  ShieldCheck, Sparkles, Target, TrendingUp, UserRound, X, Zap
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const client = axios.create({ baseURL: API });
const cx = (...v) => v.filter(Boolean).join(" ");

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("gs_token") || "");
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [auth, setAuth] = useState({ full_name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState([]);
  const [active, setActive] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [showWorkout, setShowWorkout] = useState(false);
  const [exercise, setExercise] = useState("Squat");
  const [reps, setReps] = useState(10);
  const [notice, setNotice] = useState("");

  const api = useMemo(() => axios.create({
    baseURL: API,
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  }), [token]);

  async function loadDashboard() {
    try {
      const [me, history] = await Promise.all([
        api.get("/api/auth/me"), api.get("/api/sessions")
      ]);
      setUser(me.data);
      setSessions(Array.isArray(history.data) ? history.data : []);
    } catch (e) {
      if (e.response?.status === 401) logout();
      else setError(e.response?.data?.detail || "Could not connect to the API. Check that the backend is running.");
    }
  }

  useEffect(() => { if (token) loadDashboard(); }, [token]);

  async function submitAuth(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const path = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = authMode === "login" ? { email: auth.email, password: auth.password } : auth;
      const { data } = await client.post(path, payload);
      const next = data.access_token;
      localStorage.setItem("gs_token", next);
      setToken(next);
    } catch (e) {
      setError(e.response?.data?.detail?.[0]?.msg || e.response?.data?.detail || "Authentication failed. Please check your details.");
    } finally { setBusy(false); }
  }

  function logout() {
    localStorage.removeItem("gs_token"); setToken(""); setUser(null); setSessions([]);
  }

  async function startSession() {
    try {
      await api.post("/api/sessions");
      await loadDashboard();
      setShowWorkout(true);
      setNotice("Workout session created. Camera-based recognition is the next integration milestone.");
    } catch (e) { setError(e.response?.data?.detail || "Could not start a session."); }
  }

  async function addTestRecord() {
    const current = sessions.find(s => s.status === "active");
    if (!current) { setNotice("Start a session first."); return; }
    try {
      await api.post(`/api/sessions/${current.id}/exercises`, { exercise_name: exercise, reps: Number(reps) });
      await api.post(`/api/sessions/${current.id}/finish`);
      await loadDashboard();
      setShowWorkout(false);
      setNotice("Workout record saved to your account.");
    } catch (e) { setError(e.response?.data?.detail || "Could not save workout record."); }
  }

  const totalWorkouts = sessions.length;
  const totalReps = sessions.reduce((sum, s) => sum + (s.exercises || []).reduce((n, x) => n + (x.reps || 0), 0), 0);
  const recent = sessions.slice(0, 5);

  if (!token || !user) return <AuthScreen mode={authMode} setMode={setAuthMode} values={auth} setValues={setAuth} onSubmit={submitAuth} busy={busy} error={error} />;

  return (
    <div className="app-shell">
      <aside className={cx("sidebar", menuOpen && "sidebar-open")}>
        <div className="brand"><div className="brand-mark"><Activity size={21}/></div><span>GYMSENSE<span className="brand-ai"> AI</span></span></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>{[
          [LayoutDashboard,"Overview"],[Dumbbell,"Workout Studio"],[TrendingUp,"Progress"],[UserRound,"Profile"]
        ].map(([Icon,label]) => <button key={label} onClick={() => {setActive(label);setMenuOpen(false);if(label==="Workout Studio")setShowWorkout(true);}} className={cx("nav-link",active===label&&"nav-active")}><Icon size={18}/><span>{label}</span>{label==="Workout Studio"&&<span className="nav-new">AI</span>}</button>)}</nav>
        <div className="sidebar-bottom">
          <div className="privacy-card"><ShieldCheck size={18}/><div><b>Your data stays yours</b><span>Private account · Secure access</span></div></div>
          <button className="nav-link" onClick={logout}><LogOut size={18}/><span>Sign out</span></button>
          <div className="user-mini"><div className="avatar">{(user.full_name||"U").slice(0,1).toUpperCase()}</div><div className="user-meta"><b>{user.full_name}</b><span>Personal workspace</span></div><ChevronDown size={16}/></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={()=>setMenuOpen(!menuOpen)}><Menu size={20}/></button>
          <div className="crumb">Workspace <span>/</span> <b>{active}</b></div>
          <div className="top-actions"><span className="status-pill"><i/> System online</span><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="avatar small">{(user.full_name||"U").slice(0,1).toUpperCase()}</div></div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div><div className="eyebrow"><Sparkles size={14}/> YOUR PERSONAL TRAINING SPACE</div><h1>{active==="Overview" ? <>Let's make today <span>count.</span></> : active}</h1><p className="muted">A smarter way to understand your movement and build consistency.</p></div>
            <button className="primary-btn" onClick={startSession}><Plus size={18}/> Start workout</button>
          </section>

          {error && <div className="alert error"><CircleHelp size={17}/>{String(error)}<button onClick={()=>setError("")}><X size={16}/></button></div>}
          {notice && <div className="alert success"><Check size={17}/>{notice}<button onClick={()=>setNotice("")}><X size={16}/></button></div>}

          {active==="Profile" ? <section className="panel profile-panel"><div className="avatar profile-avatar">{(user.full_name||"U").slice(0,1).toUpperCase()}</div><div><h2>{user.full_name}</h2><p className="muted">{user.email}</p><span className="status-pill"><ShieldCheck size={14}/> Authenticated account</span></div></section> :
          active==="Workout Studio" ? <WorkoutPanel onStart={startSession} onSave={addTestRecord} show={showWorkout} exercise={exercise} setExercise={setExercise} reps={reps} setReps={setReps} sessions={sessions}/> :
          <>
            <section className="hero-card">
              <div className="hero-copy"><div className="hero-tag"><Zap size={13}/> THE NEXT REP STARTS HERE</div><h2>Train with purpose.<br/><span>Progress with insight.</span></h2><p>Your workout history, movement insights, and training space — together in one place.</p><button className="hero-btn" onClick={startSession}>Enter workout studio <ArrowUpRight size={17}/></button></div>
              <div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-core"><Activity size={58}/></div><div className="float-chip chip-top"><Target size={15}/> Form focused</div><div className="float-chip chip-bottom"><Flame size={15}/> Keep building</div></div>
              <div className="hero-glow"/>
            </section>
            <section className="stats-grid">
              <Stat icon={Dumbbell} label="Total workouts" value={totalWorkouts} foot="Saved sessions" />
              <Stat icon={Activity} label="Total reps logged" value={totalReps} foot="Across your sessions" />
              <Stat icon={Clock3} label="Latest activity" value={sessions[0] ? new Date(sessions[0].started_at).toLocaleDateString() : "—"} foot="Most recent session" />
              <Stat icon={TrendingUp} label="Consistency" value={totalWorkouts ? "Building" : "Start today"} foot="Every session counts" />
            </section>
            <section className="lower-grid">
              <div className="panel history-panel"><div className="panel-heading"><div><h3>Recent workouts</h3><p>Your latest saved training sessions</p></div><button className="text-btn" onClick={()=>setActive("Progress")}>View progress <ArrowUpRight size={15}/></button></div>
                {recent.length ? <div className="history-list">{recent.map(s=><div className="history-item" key={s.id}><div className="history-icon"><Dumbbell size={18}/></div><div className="history-main"><b>Workout session</b><span>{new Date(s.started_at).toLocaleString()}</span><small>{(s.exercises||[]).map(x=>x.exercise_name).join(", ") || "No exercise records"}</small></div><div className="history-end"><b>{(s.exercises||[]).reduce((n,x)=>n+x.reps,0)} reps</b><span className={cx("session-status",s.status==="finished"&&"finished")}>{s.status}</span></div></div>)}</div> : <div className="empty-state"><div className="empty-icon"><Dumbbell size={23}/></div><b>Your story starts with one session.</b><span>Start a workout to see your history here.</span><button className="outline-btn" onClick={startSession}>Start first workout</button></div>}
              </div>
              <div className="panel side-panel"><div className="panel-heading"><div><h3>Training focus</h3><p>Built for steady progress</p></div><div className="spark-icon"><Sparkles size={17}/></div></div><div className="focus-visual"><div className="focus-ring"><div><b>AI</b><span>READY</span></div></div></div><div className="focus-note"><b>Movement intelligence</b><p>Exercise recognition and live rep counting are coming into the Workout Studio.</p></div><div className="feature-row"><span><Camera size={16}/> Camera-based analysis</span><span className="coming">COMING NEXT</span></div><div className="feature-row"><span><Zap size={16}/> Live rep counter</span><span className="coming">COMING NEXT</span></div></div>
            </section>
          </>}
          <footer>GYMSENSE AI <span>•</span> Built for better movement, one session at a time.</footer>
        </div>
      </main>
    </div>
  );
}

function Stat({icon:Icon,label,value,foot}) { return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className="stat-icon"><Icon size={17}/></div></div><strong>{value}</strong><small>{foot}</small></div>; }

function WorkoutPanel({onStart,onSave,show,exercise,setExercise,reps,setReps,sessions}) {
  const active = sessions.find(s=>s.status==="active");
  return <section className="workout-layout"><div className="panel camera-panel"><div className="camera-placeholder"><div className="camera-glow"/><div className="camera-symbol"><Camera size={34}/></div><b>AI Workout Studio</b><span>Camera recognition is being integrated.</span><div className="camera-label"><i/> CAMERA MODULE · NOT CONNECTED</div></div><div className="camera-caption"><div><b>Live movement analysis</b><span>Camera processing will run locally in your browser.</span></div><span className="coming">IN DEVELOPMENT</span></div></div><div className="panel workout-controls"><div className="panel-heading"><div><h3>Session controls</h3><p>Manage your workout session</p></div><Dumbbell size={19}/></div><div className="session-box"><span>SESSION STATUS</span><b className={active?"active-text":""}>{active?"Active session":"No active session"}</b></div><button className="primary-btn full" onClick={onStart}><Plus size={17}/> Start new session</button><div className="divider-label">API TEST RECORD</div><label className="field-label">Exercise</label><select value={exercise} onChange={e=>setExercise(e.target.value)}><option>Squat</option><option>Push-up</option><option>Bicep curl</option></select><label className="field-label">Reps to save</label><input type="number" min="0" max="10000" value={reps} onChange={e=>setReps(e.target.value)}/><button className="outline-btn full" disabled={!active} onClick={onSave}><Check size={16}/> Save & finish session</button><p className="tiny-note">This manual control is for backend testing. It does not represent AI-detected repetitions.</p></div></section>;
}

function AuthScreen({mode,setMode,values,setValues,onSubmit,busy,error}) {
  return <div className="auth-shell"><div className="auth-art"><div className="auth-brand"><div className="brand-mark"><Activity size={22}/></div> GYMSENSE <span>AI</span></div><div className="auth-message"><div className="eyebrow"><Sparkles size={14}/> INTELLIGENCE IN EVERY REP</div><h1>Move better.<br/><span>Know your progress.</span></h1><p>Your personal workout space, powered by movement intelligence and built around your goals.</p><div className="auth-points"><span><ShieldCheck size={17}/> Private by design</span><span><Activity size={17}/> Movement focused</span><span><TrendingUp size={17}/> Progress that matters</span></div></div><div className="auth-orb"><div/></div><div className="auth-footer">GYMSENSE AI · YOUR TRAINING, YOUR DATA</div></div><div className="auth-side"><div className="auth-form-wrap"><div className="mobile-brand"><div className="brand-mark"><Activity size={20}/></div> GYMSENSE <span>AI</span></div><div className="form-kicker">WELCOME TO YOUR WORKSPACE</div><h2>{mode==="login"?"Welcome back":"Create your account"}</h2><p className="muted">{mode==="login"?"Sign in to continue your training journey.":"Start building a smarter training routine."}</p><form onSubmit={onSubmit}>{mode==="register"&&<><label>Full name</label><input required minLength="2" maxLength="120" autoComplete="name" placeholder="Your name" value={values.full_name} onChange={e=>setValues({...values,full_name:e.target.value})}/></>}<label>Email address</label><input type="email" required autoComplete="email" placeholder="you@example.com" value={values.email} onChange={e=>setValues({...values,email:e.target.value})}/><label>Password</label><input type="password" required minLength={mode==="register"?12:1} autoComplete={mode==="login"?"current-password":"new-password"} placeholder={mode==="register"?"At least 12 characters":"Enter your password"} value={values.password} onChange={e=>setValues({...values,password:e.target.value})}/>{error&&<div className="form-error">{String(error)}</div>}<button className="primary-btn auth-submit" disabled={busy}>{busy?"Please wait…":mode==="login"?"Sign in":"Create account"} <ArrowUpRight size={17}/></button></form><div className="switch-auth">{mode==="login"?"New to GymSense AI?":"Already have an account?"} <button onClick={()=>setMode(mode==="login"?"register":"login")}>{mode==="login"?"Create account":"Sign in"}</button></div><div className="auth-legal"><ShieldCheck size={14}/> Your workout history is linked to your account.</div></div></div></div>;
}

export default App;