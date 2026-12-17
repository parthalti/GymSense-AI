import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import LiveWorkout from "./components/LiveWorkout";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell } from "recharts";
import {
  Activity, ArrowUpRight, Bell, Camera, Check, ChevronDown, CircleHelp,
  Clock3, Dumbbell, Flame, LayoutDashboard, LogOut, Menu, Plus, Settings,
  ShieldCheck, Sparkles, Target, TrendingUp, UserRound, X, Zap
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "";
let csrfToken = "";
let csrfPromise = null;
const client = axios.create({ baseURL: API, withCredentials: true });
client.interceptors.request.use(config => {
  if (["post", "put", "patch", "delete"].includes((config.method || "get").toLowerCase()) && csrfToken) {
    config.headers["X-CSRF-Token"] = csrfToken;
  }
  return config;
});

async function refreshCsrf() {
  if (!csrfPromise) {
    csrfPromise = client.get("/api/auth/csrf")
      .then(({ data }) => {
        csrfToken = data.csrf_token;
        return csrfToken;
      })
      .finally(() => { csrfPromise = null; });
  }
  return csrfPromise;
}
const cx = (...v) => v.filter(Boolean).join(" ");

function App() {
  const [token, setToken] = useState("");
  const [sessionVersion, setSessionVersion] = useState(0);
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [auth, setAuth] = useState({ full_name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [sessions, setSessions] = useState([]);
  const [active, setActive] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [showWorkout, setShowWorkout] = useState(false);
  const [exercise, setExercise] = useState("Squat");
  const [reps, setReps] = useState(10);
  const [notice, setNotice] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [emailVerificationEnabled, setEmailVerificationEnabled] = useState(false);

  const api = useMemo(() => {
    const instance = axios.create({ baseURL: API, withCredentials: true });
    instance.interceptors.request.use(config => {
      if (["post", "put", "patch", "delete"].includes((config.method || "get").toLowerCase()) && csrfToken) {
        config.headers["X-CSRF-Token"] = csrfToken;
      }
      return config;
    });
    return instance;
  }, []);

  async function loadDashboard() {
    try {
      await refreshCsrf();
      const [me, history] = await Promise.all([
        api.get("/api/auth/me"), api.get("/api/sessions")
      ]);
      setUser(me.data);
      setSessions(Array.isArray(history.data) ? history.data : []);
    } catch (e) {
      if (e.response?.status === 401) clearAuth();
      else setError(e.response?.data?.detail || "Could not connect to the API. Check that the backend is running.");
    }
  }

  useEffect(() => {
    if (token) loadDashboard();
  }, [token, sessionVersion]);

  useEffect(() => {
    client.get("/api/health")
      .then(({ data }) => {
        setRegistrationEnabled(Boolean(data.registration_enabled));
        setEmailVerificationEnabled(Boolean(data.email_verification_enabled));
      })
      .catch(() => setRegistrationEnabled(false));
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const hashParams = new URLSearchParams(url.hash.slice(1));
    const verificationToken = hashParams.get("verify");
    const passwordToken = hashParams.get("reset");
    if (verificationToken) {
      url.hash = "";
      window.history.replaceState({}, "", url.pathname + url.search);
      refreshCsrf().then(() => client.post("/api/auth/verify-email", { token: verificationToken }))
        .then(() => {
          setAuthMode("login");
          setAuthNotice("Email verified. You can now sign in.");
        })
        .catch(e => setError(e.response?.data?.detail || "This verification link is invalid or expired."));
    } else if (passwordToken) {
      url.hash = "";
      window.history.replaceState({}, "", url.pathname + url.search);
      setResetToken(passwordToken);
      setAuthMode("reset");
      setAuthNotice("Choose a new password for your account.");
    } else {
      setToken("cookie-session");
    }
  }, []);

  async function submitAuth(e) {
    e.preventDefault(); setBusy(true); setError(""); setAuthNotice("");
    try {
      await refreshCsrf();
      if (authMode === "register") {
        await client.post("/api/auth/register", auth);
        if (emailVerificationEnabled) {
          setAuthMode("verify");
          setAuthNotice("Your account is created. Check your inbox for the verification link before signing in.");
          setAuth(values => ({ ...values, password: "" }));
        } else {
          setToken("cookie-session");
          setSessionVersion(version => version + 1);
          setAuth(values => ({ ...values, password: "" }));
        }
      } else {
        await client.post("/api/auth/login", { email: auth.email, password: auth.password });
        setToken("cookie-session");
        setSessionVersion(version => version + 1);
      }
    } catch (e) {
      const detail = e.response?.data?.detail?.[0]?.msg || e.response?.data?.detail || "Authentication failed. Please check your details.";
      if (authMode === "register" && e.response?.status === 503) {
        setAuthMode("verify");
        setAuthNotice(detail);
      } else setError(detail);
    } finally { setBusy(false); }
  }

  async function requestPasswordReset(e) {
    e.preventDefault(); setBusy(true); setError(""); setAuthNotice("");
    try {
      await refreshCsrf();
      await client.post("/api/auth/forgot-password", { email: auth.email });
      setAuthMode("login");
      setAuthNotice("If an account exists for that email, a password reset link will arrive shortly.");
    } catch {
      setError("Could not submit the request. Please try again later.");
    } finally { setBusy(false); }
  }

  async function resendVerification() {
    setBusy(true); setError(""); setAuthNotice("");
    try {
      await refreshCsrf();
      await client.post("/api/auth/resend-verification", { email: auth.email });
      setAuthNotice("If the account needs verification, a fresh link will be sent.");
    } catch {
      setError("Email delivery is temporarily unavailable. Please try again later.");
    } finally { setBusy(false); }
  }

  async function submitPasswordReset(e) {
    e.preventDefault(); setBusy(true); setError(""); setAuthNotice("");
    try {
      await refreshCsrf();
      await client.post("/api/auth/reset-password", { token: resetToken, password: auth.password });
      setResetToken("");
      setAuth(values => ({ ...values, password: "" }));
      setAuthMode("login");
      setAuthNotice("Password updated. Sign in with your new password.");
    } catch (e) {
      setError(e.response?.data?.detail || "This password reset link is invalid or expired.");
    } finally { setBusy(false); }
  }

  function clearAuth() {
    csrfToken = ""; setToken(""); setUser(null); setSessions([]);
  }

  async function logout() {
    try { await api.post("/api/auth/logout"); } catch {}
    clearAuth();
  }

  async function deleteAccount(e) {
    e.preventDefault();
    if (!window.confirm("Permanently delete your account and all saved workout history? This cannot be undone.")) return;
    try {
      await api.delete("/api/auth/account", { data: { password: deletePassword } });
      clearAuth();
      setDeletePassword("");
      setNotice("Your account and saved workout data have been deleted.");
    } catch (e) {
      setError(e.response?.data?.detail || "Could not delete the account. Check your password and try again.");
    }
  }

  async function startSession() {
    setActive("Workout Studio");
    setShowWorkout(true);
    setError("");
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

  if (!token || !user) return <AuthScreen mode={authMode} setMode={setAuthMode} values={auth} setValues={setAuth} onSubmit={submitAuth} onForgot={requestPasswordReset} onReset={submitPasswordReset} onResend={resendVerification} busy={busy} error={error} notice={authNotice} registrationEnabled={registrationEnabled} emailVerificationEnabled={emailVerificationEnabled} />;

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

          {active==="Profile" ? <><section className="panel profile-panel"><div className="avatar profile-avatar">{(user.full_name||"U").slice(0,1).toUpperCase()}</div><div><h2>{user.full_name}</h2><p className="muted">{user.email}</p><span className="status-pill"><ShieldCheck size={14}/> Authenticated account</span></div></section><section className="panel danger-zone"><h3>Delete account</h3><p className="muted">Permanently remove your account and all associated workout history. This cannot be undone.</p><form className="auth-form-wrap" onSubmit={deleteAccount}><label className="field-label" htmlFor="delete-password">CONFIRM YOUR PASSWORD</label><input id="delete-password" type="password" autoComplete="current-password" value={deletePassword} onChange={e=>setDeletePassword(e.target.value)} required/><button className="outline-btn" type="submit">Delete account and data</button></form></section></> :
          active==="Workout Studio" ? <LiveWorkout api={api} sessions={sessions} onCompleted={loadDashboard}/> :
          active==="Progress" ? <ProgressView sessions={sessions}/> :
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
                {recent.length ? <div className="history-list">{recent.map(s=><div className="history-item" key={s.id}><div className="history-icon"><Dumbbell size={18}/></div><div className="history-main"><b>Workout session</b><span>{new Date(s.started_at).toLocaleString()}</span><small>{(s.exercises||[]).map(x=>x.exercise_name).join(", ") || "No exercise records"}</small></div><div className="history-end"><b>{(s.exercises||[]).reduce((n,x)=>n+(Number(x.reps)||0),0)} reps · {(s.exercises||[]).reduce((n,x)=>n+(Number(x.duration_seconds)||0),0)}s</b><span className={cx("session-status",s.status==="finished"&&"finished")}>{s.status}</span></div></div>)}</div> : <div className="empty-state"><div className="empty-icon"><Dumbbell size={23}/></div><b>Your story starts with one session.</b><span>Start a workout to see your history here.</span><button className="outline-btn" onClick={startSession}>Start first workout</button></div>}
              </div>
              <div className="panel side-panel"><div className="panel-heading"><div><h3>Training focus</h3><p>Built for steady progress</p></div><div className="spark-icon"><Sparkles size={17}/></div></div><div className="focus-visual"><div className="focus-ring"><div><b>GS</b><span>ON-DEVICE</span></div></div></div><div className="focus-note"><b>Movement intelligence</b><p>Pose tracking, gesture controls and rep estimates run locally in your browser.</p></div><div className="feature-row"><span><Camera size={16}/> Local camera analysis</span><span className="coming">READY</span></div><div className="feature-row"><span><Zap size={16}/> Rep estimates</span><span className="coming">READY</span></div></div>
            </section>
          </>}
          <footer>GYMSENSE AI <span>•</span> Built for better movement, one session at a time.</footer>
        </div>
      </main>
    </div>
  );
}

function Stat({icon:Icon,label,value,foot}) { return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className="stat-icon"><Icon size={17}/></div></div><strong>{value}</strong><small>{foot}</small></div>; }

function ProgressView({ sessions }) {
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState("all");
  const valid = sessions.filter(s => s.status === "finished" || (s.exercises || []).length);
  const totalReps = valid.reduce((sum,s) => sum + (s.exercises || []).reduce((n,x) => n + (Number(x.reps) || 0),0),0);
  const totalHoldSeconds = valid.reduce((sum,s) => sum + (s.exercises || []).reduce((n,x) => n + (Number(x.duration_seconds) || 0),0),0);
  const formatHoldTime = seconds => {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
  };
  const days = Array.from({length:7},(_,i) => {
    const date = new Date(); date.setHours(0,0,0,0); date.setDate(date.getDate()-(6-i));
    const key = date.toLocaleDateString("en-CA");
    const daySessions = valid.filter(s => new Date(s.started_at).toLocaleDateString("en-CA") === key);
    return { day: date.toLocaleDateString("en-US",{weekday:"short"}), workouts:daySessions.length, reps:daySessions.reduce((n,s)=>n+(s.exercises||[]).reduce((a,x)=>a+(Number(x.reps)||0),0),0), holdMinutes:Math.round(daySessions.reduce((n,s)=>n+(s.exercises||[]).reduce((a,x)=>a+(Number(x.duration_seconds)||0),0),0)/60*10)/10 };
  });
  const exerciseMap = {};
  valid.forEach(s => (s.exercises || []).forEach(x => { const name=x.exercise_name || "Other"; exerciseMap[name]=(exerciseMap[name]||0)+(Number(x.reps)||0); }));
  const split = Object.entries(exerciseMap).map(([name,value])=>({name,value}));
  const holdMap = {};
  valid.forEach(s => (s.exercises || []).forEach(x => { const seconds=Number(x.duration_seconds)||0; if(seconds>0){const name=x.exercise_name||"Other";holdMap[name]=(holdMap[name]||0)+seconds;} }));
  const holdSplit = Object.entries(holdMap).map(([name,value])=>({name,value}));
  const palette = ["#d7ff3f","#a8b59a","#778078","#e7e5da","#59635a"];
  const now = new Date();
  const startThisWeek = new Date(now); startThisWeek.setHours(0,0,0,0); startThisWeek.setDate(startThisWeek.getDate()-6);
  const startPreviousWeek = new Date(startThisWeek); startPreviousWeek.setDate(startPreviousWeek.getDate()-7);
  const inRange = (s,start,end) => { const d=new Date(s.started_at); return d>=start && d<end; };
  const thisWeek = valid.filter(s=>inRange(s,startThisWeek,new Date(now.getTime()+1)));
  const previousWeek = valid.filter(s=>inRange(s,startPreviousWeek,startThisWeek));
  const weekReps = list => list.reduce((n,s)=>n+(s.exercises||[]).reduce((a,x)=>a+(Number(x.reps)||0),0),0);
  const weekHolds = list => list.reduce((n,s)=>n+(s.exercises||[]).reduce((a,x)=>a+(Number(x.duration_seconds)||0),0),0);
  const deltaLabel = (current,previous) => previous===0 ? (current>0?"+100% (from zero)":"No change") : `${current>=previous?"+":""}${Math.round((current-previous)/previous*100)}%`;
  const filteredHistory = valid.filter(s => {
    const exercises=s.exercises||[];
    const matchesQuery = !historyQuery || exercises.some(x=>(x.exercise_name||"").toLowerCase().includes(historyQuery.toLowerCase()));
    const matchesFilter = historyFilter==="all" || (historyFilter==="reps" && exercises.some(x=>(Number(x.reps)||0)>0)) || (historyFilter==="holds" && exercises.some(x=>(Number(x.duration_seconds)||0)>0));
    return matchesQuery && matchesFilter;
  });
  return <section className="progress-page">
    <div className="progress-intro"><div><div className="eyebrow"><TrendingUp size={14}/> YOUR TRAINING DATA</div><h2>Progress, <span>in motion.</span></h2><p className="muted">A clear view of sessions, repetitions, and timed holds saved to your account.</p></div><div className="progress-stamp">GS / DATA LOG</div></div>
    <div className="progress-kpis">
      <div className="progress-kpi"><span>SESSIONS LOGGED</span><b>{valid.length}</b><small>Saved workouts</small></div>
      <div className="progress-kpi accent-kpi"><span>TOTAL REPS</span><b>{totalReps.toLocaleString()}</b><small>Across recorded exercises</small></div>
      <div className="progress-kpi"><span>EXERCISES TRACKED</span><b>{split.length}</b><small>Distinct exercise types</small></div>
      <div className="progress-kpi"><span>TOTAL HOLD TIME</span><b>{formatHoldTime(totalHoldSeconds)}</b><small>Time inside experimental pose ranges</small></div>
    </div>
    <div className="panel progress-week-insights" style={{padding:"20px",marginBottom:18}}>
      <div className="panel-heading"><div><h3>Weekly snapshot</h3><p>Last 7 days compared with the 7 days before that</p></div><span className="chart-unit">ACTIVITY COMPARISON</span></div>
      <div className="progress-kpis" style={{marginBottom:0}}>
        <div className="progress-kpi"><span>WORKOUTS</span><b>{thisWeek.length}</b><small>{deltaLabel(thisWeek.length,previousWeek.length)} vs previous week</small></div>
        <div className="progress-kpi"><span>REPS</span><b>{weekReps(thisWeek).toLocaleString()}</b><small>{deltaLabel(weekReps(thisWeek),weekReps(previousWeek))} vs previous week</small></div>
        <div className="progress-kpi"><span>HOLD TIME</span><b>{formatHoldTime(weekHolds(thisWeek))}</b><small>{deltaLabel(weekHolds(thisWeek),weekHolds(previousWeek))} vs previous week</small></div>
      </div>
      <p className="muted" style={{fontSize:12,marginTop:14}}>Descriptive summaries of saved records only — not a training recommendation or a measure of exercise quality.</p>
    </div>
    <div className="progress-charts">
      <div className="panel progress-chart-panel"><div className="panel-heading"><div><h3>Weekly activity</h3><p>Repetitions from your last seven days</p></div><span className="chart-unit">REPS / DAY</span></div>
        {totalReps ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={days} margin={{top:12,right:8,left:-18,bottom:0}}><CartesianGrid stroke="#30362d" vertical={false}/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:"#8e958b",fontSize:11}}/><YAxis axisLine={false} tickLine={false} tick={{fill:"#737b71",fontSize:10}}/><Tooltip cursor={{fill:"#d7ff3f12"}} contentStyle={{background:"#1a1d19",border:"1px solid #3a4435",borderRadius:10,color:"#f1f0e8"}}/><Bar dataKey="reps" fill="#d7ff3f" radius={[5,5,0,0]} maxBarSize={34}/></BarChart></ResponsiveContainer></div> : <div className="chart-empty"><Activity size={25}/><b>Your activity chart will appear here.</b><span>Finish a workout to start building your data history.</span></div>}
      </div>
      <div className="panel progress-chart-panel exercise-breakdown"><div className="panel-heading"><div><h3>Exercise mix</h3><p>Reps by exercise type</p></div><span className="chart-unit">ALL TIME</span></div>
        {split.length ? <><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={split} dataKey="value" nameKey="name" innerRadius={62} outerRadius={88} paddingAngle={3} stroke="none">{split.map((x,i)=><Cell key={x.name} fill={palette[i%palette.length]}/>)}</Pie><Tooltip contentStyle={{background:"#1a1d19",border:"1px solid #3a4435",borderRadius:10,color:"#f1f0e8"}}/></PieChart></ResponsiveContainer><div className="donut-center"><b>{totalReps.toLocaleString()}</b><span>TOTAL REPS</span></div></div><div className="exercise-legend">{split.map((x,i)=><div key={x.name}><i style={{background:palette[i%palette.length]}}/><span>{x.name}</span><b>{x.value.toLocaleString()}</b></div>)}</div></> : <div className="chart-empty"><Dumbbell size={25}/><b>No exercise breakdown yet.</b><span>Saved exercise records will appear here.</span></div>}
      </div>
    </div>
    <div className="progress-charts progress-hold-charts">
      <div className="panel progress-chart-panel"><div className="panel-heading"><div><h3>Timed holds</h3><p>Estimated hold time across your last seven days</p></div><span className="chart-unit">MINUTES / DAY</span></div>
        {days.some(day=>day.holdMinutes>0) ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={days} margin={{top:12,right:8,left:-18,bottom:0}}><CartesianGrid stroke="#30362d" vertical={false}/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:"#8e958b",fontSize:11}}/><YAxis axisLine={false} tickLine={false} tick={{fill:"#737b71",fontSize:10}}/><Tooltip cursor={{fill:"#d7ff3f12"}} contentStyle={{background:"#1a1d19",border:"1px solid #3a4435",borderRadius:10,color:"#f1f0e8"}} formatter={value=>[`${value} min`,"Hold time"]}/><Bar dataKey="holdMinutes" name="Hold time" fill="#a8b59a" radius={[5,5,0,0]} maxBarSize={34}/></BarChart></ResponsiveContainer></div> : <div className="chart-empty"><Clock3 size={25}/><b>No timed holds yet.</b><span>Completed plank or wall-sit estimates will appear here.</span></div>}
      </div>
      <div className="panel progress-chart-panel"><div className="panel-heading"><div><h3>Hold exercise breakdown</h3><p>Recorded time by exercise type</p></div><span className="chart-unit">ALL TIME</span></div>
        {holdSplit.length ? <div className="hold-breakdown-list">{holdSplit.sort((x,y)=>y.value-x.value).map(x=><div className="hold-breakdown-row" key={x.name}><span>{x.name}</span><b>{formatHoldTime(x.value)}</b><div><i style={{width:`${Math.max(4,x.value/Math.max(...holdSplit.map(item=>item.value))*100)}%`}}/></div></div>)}</div> : <div className="chart-empty"><Clock3 size={25}/><b>No timed exercise records yet.</b><span>Time-based exercise records will appear here.</span></div>}
      </div>
    </div>
    <div className="panel progress-history"><div className="panel-heading"><div><h3>Session archive</h3><p>Search and filter your saved training log</p></div><span className="chart-unit">{filteredHistory.length} / {valid.length} RECORDS</span></div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"0 0 16px"}}>
        <input aria-label="Search exercise history" placeholder="Search exercise name…" value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)} style={{flex:"1 1 220px",minWidth:0}}/>
        <select aria-label="Filter workout history" value={historyFilter} onChange={e=>setHistoryFilter(e.target.value)} style={{flex:"0 1 180px"}}><option value="all">All records</option><option value="reps">Rep exercises</option><option value="holds">Timed holds</option></select>
      </div>
      {filteredHistory.length ? <div className="archive-list">{filteredHistory.map(s=><div className="archive-row" key={s.id}><div className="archive-date"><b>{new Date(s.started_at).toLocaleDateString("en-US",{day:"2-digit"})}</b><span>{new Date(s.started_at).toLocaleDateString("en-US",{month:"short",year:"numeric"})}</span></div><div className="archive-info"><b>Training session</b><span>{(s.exercises||[]).map(x=>x.exercise_name).filter(Boolean).join(" / ") || "No exercise details"}</span></div><div className="archive-total"><b>{(s.exercises||[]).reduce((n,x)=>n+(Number(x.reps)||0),0)} reps</b><span>{formatHoldTime((s.exercises||[]).reduce((n,x)=>n+(Number(x.duration_seconds)||0),0))} HOLD</span></div><span className="archive-status">{s.status}</span></div>)}</div> : <div className="archive-empty">{valid.length ? "No sessions match these filters." : "Your completed workouts will be stored here automatically."}</div>}
    </div>
  </section>;
}

function WorkoutPanel({onStart,onSave,show,exercise,setExercise,reps,setReps,sessions}) {
  const active = sessions.find(s=>s.status==="active");
  return <section className="workout-layout"><div className="panel camera-panel"><div className="camera-placeholder"><div className="camera-glow"/><div className="camera-symbol"><Camera size={34}/></div><b>AI Workout Studio</b><span>Camera recognition is being integrated.</span><div className="camera-label"><i/> CAMERA MODULE · NOT CONNECTED</div></div><div className="camera-caption"><div><b>Live movement analysis</b><span>Camera processing will run locally in your browser.</span></div><span className="coming">IN DEVELOPMENT</span></div></div><div className="panel workout-controls"><div className="panel-heading"><div><h3>Session controls</h3><p>Manage your workout session</p></div><Dumbbell size={19}/></div><div className="session-box"><span>SESSION STATUS</span><b className={active?"active-text":""}>{active?"Active session":"No active session"}</b></div><button className="primary-btn full" onClick={onStart}><Plus size={17}/> Start new session</button><div className="divider-label">API TEST RECORD</div><label className="field-label">Exercise</label><select value={exercise} onChange={e=>setExercise(e.target.value)}><option>Squat</option><option>Push-up</option><option>Bicep curl</option></select><label className="field-label">Reps to save</label><input type="number" min="0" max="10000" value={reps} onChange={e=>setReps(e.target.value)}/><button className="outline-btn full" disabled={!active} onClick={onSave}><Check size={16}/> Save & finish session</button><p className="tiny-note">This manual control is for backend testing. It does not represent AI-detected repetitions.</p></div></section>;
}

function AuthScreen({mode,setMode,values,setValues,onSubmit,onForgot,onReset,onResend,busy,error,notice,registrationEnabled,emailVerificationEnabled}) {
  const titles = {login:"Welcome back",register:"Create your account",forgot:"Reset your password",reset:"Choose a new password",verify:"Check your inbox"};
  const descriptions = {
    login: "Sign in or create an account to continue your training journey.",
    register:"Start building a smarter training routine.",
    forgot:"Enter your email. If an account exists, we'll send a reset link.",
    reset:"Choose a new password for your account.",
    verify:"Verify your email address before signing in."
  };
  const handler = mode === "forgot" ? onForgot : mode === "reset" ? onReset : onSubmit;
  return <div className="auth-shell"><div className="auth-art"><div className="auth-brand"><div className="brand-mark"><Activity size={22}/></div> GYMSENSE <span>AI</span></div><div className="auth-message"><div className="eyebrow"><Sparkles size={14}/> INTELLIGENCE IN EVERY REP</div><h1>Move better.<br/><span>Know your progress.</span></h1><p>Your personal workout space, powered by movement intelligence and built around your goals.</p><div className="auth-points"><span><ShieldCheck size={17}/> Private by design</span><span><Activity size={17}/> Movement focused</span><span><TrendingUp size={17}/> Progress that matters</span></div></div><div className="auth-orb"><div/></div><div className="auth-footer">GYMSENSE AI · YOUR TRAINING, YOUR DATA</div></div><div className="auth-side"><div className="auth-form-wrap"><div className="mobile-brand"><div className="brand-mark"><Activity size={20}/></div> GYMSENSE <span>AI</span></div><div className="form-kicker">WELCOME TO YOUR WORKSPACE</div><h2>{titles[mode] || titles.login}</h2><p className="muted">{descriptions[mode] || descriptions.login}</p>
    {notice && <div className="form-success">{notice}</div>}
    {error && <div className="form-error">{String(error)}</div>}
    {mode === "verify" ? <div className="auth-flow-actions"><button className="primary-btn auth-submit" type="button" onClick={onResend} disabled={busy}>{busy?"Please wait…":"Resend verification email"}</button><button className="text-btn" type="button" onClick={()=>setMode("login")}>Back to sign in</button></div> :
      <form onSubmit={handler}>
        {mode === "register" && <><label>Full name</label><input required minLength="2" maxLength="120" autoComplete="name" placeholder="Your name" value={values.full_name} onChange={e=>setValues({...values,full_name:e.target.value})}/></>}
        {mode !== "reset" && <><label>Email address</label><input type="email" required autoComplete="email" placeholder="you@example.com" value={values.email} onChange={e=>setValues({...values,email:e.target.value})}/></>}
        {(mode === "login" || mode === "register" || mode === "reset") && <><label>{mode === "reset" ? "New password" : "Password"}</label><input type="password" required minLength={mode==="register"||mode==="reset"?12:1} maxLength="128" autoComplete={mode==="login"?"current-password":"new-password"} placeholder={mode==="login"?"Enter your password":"At least 12 characters"} value={values.password} onChange={e=>setValues({...values,password:e.target.value})}/></>}
        <button className="primary-btn auth-submit" disabled={busy}>{busy?"Please wait…":mode==="login"?"Sign in":mode==="register"?"Create account":mode==="forgot"?"Send reset link":"Update password"} <ArrowUpRight size={17}/></button>
      </form>}
    <div className="switch-auth">
      {mode === "login" && <>{emailVerificationEnabled && <><button type="button" onClick={()=>setMode("forgot")}>Forgot password?</button><span> · </span></>}<span>New to GymSense AI? </span><button type="button" onClick={()=>setMode("register")}>Create account</button></>}
      {mode === "register" && <>Already have an account? <button type="button" onClick={()=>setMode("login")}>Sign in</button></>}
      {(mode === "forgot" || mode === "reset") && <button type="button" onClick={()=>setMode("login")}>Back to sign in</button>}
    </div>
    <div className="auth-legal"><ShieldCheck size={14}/> Your workout history is linked to your account.</div>
  </div></div></div>;
}

export default App;