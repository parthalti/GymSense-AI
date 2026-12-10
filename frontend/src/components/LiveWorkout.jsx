import { useCallback, useEffect, useRef, useState } from "react";
import { FilesetResolver, PoseLandmarker, HandLandmarker, DrawingUtils } from "@mediapipe/tasks-vision";
import { Activity, Camera, CameraOff, Check, CircleStop, Hand, LoaderCircle, Pause, Play, RefreshCw, ShieldCheck, Sparkles, Volume2 } from "lucide-react";

const VISION_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20/wasm";
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const EXERCISES = ["Squat", "Push-up", "Bicep curl"];

function angle(a,b,c) {
  if (!a || !b || !c) return 0;
  const r = Math.atan2(c.y-b.y,c.x-b.x)-Math.atan2(a.y-b.y,a.x-b.x);
  let d=Math.abs(r*180/Math.PI); return d>180?360-d:d;
}
function visible(points, ids) { return ids.every(i=>points[i] && (points[i].visibility ?? 1)>.45); }
function exerciseAngle(points, name) {
  if(name==="Squat") {
    const left=angle(points[23],points[25],points[27]), right=angle(points[24],points[26],points[28]);
    const valid = [left,right].filter((v,i)=>visible(points,i===0?[23,25,27]:[24,26,28]));
    return valid.length ? valid.reduce((sum,value)=>sum+value,0)/valid.length : 0;
  }
  if(name==="Push-up") {
    const left=angle(points[11],points[13],points[15]), right=angle(points[12],points[14],points[16]);
    const valid = [left,right].filter((v,i)=>visible(points,i===0?[11,13,15]:[12,14,16]));
  return valid.length ? valid.reduce((sum,value)=>sum+value,0)/valid.length : 0;
  }
  const left=angle(points[11],points[13],points[15]), right=angle(points[12],points[14],points[16]);
  const valid = [left,right].filter((v,i)=>visible(points,i===0?[11,13,15]:[12,14,16]));
  return valid.length ? valid.reduce((sum,value)=>sum+value,0)/valid.length : 0;
}
function fingers(hand) {
  const tip=[8,12,16,20], pip=[6,10,14,18];
  const extended=tip.map((t,i)=>hand[t].y < hand[pip[i]].y);
  const thumb=hand[4].x < hand[3].x ? hand[4].x < hand[2].x-.025 : hand[4].x > hand[2].x+.025;
  const count=extended.filter(Boolean).length;
  if(count===4 && thumb) return "palm";
  if(count===0 && thumb) return "thumb";
  if(extended[0]&&extended[1]&&!extended[2]&&!extended[3]) return "victory";
  if(count===0&&!thumb) return "fist";
  return "";
}

export default function LiveWorkout({ api, sessions, onCompleted }) {
  const videoRef=useRef(null), canvasRef=useRef(null), streamRef=useRef(null);
  const poseRef=useRef(null), handRef=useRef(null), rafRef=useRef(0), lastFrame=useRef(0);
  const phaseRef=useRef("up"), phaseCandidateRef=useRef(""), phaseCandidateSinceRef=useRef(0), lastGesture=useRef(""), gestureSince=useRef(0), gestureCooldown=useRef(0), gestureUiAt=useRef(0);
  const repRef=useRef(0), repTotalsRef=useRef({}), finishSnapshotRef=useRef(null), sessionRef=useRef(null), exerciseRef=useRef("Squat"), pausedRef=useRef(false), lastRepAt=useRef(0);
  const [exercise,setExercise]=useState("Squat"), [reps,setReps]=useState(0);
  const [status,setStatus]=useState("idle"), [message,setMessage]=useState("Choose an exercise and start your session.");
  const [cameraError,setCameraError]=useState(""), [gesture,setGesture]=useState("None"), [gestureCandidate,setGestureCandidate]=useState(""), [gestureProgress,setGestureProgress]=useState(0);
  const [angleValue,setAngleValue]=useState(0), [sessionId,setSessionId]=useState(null);
  const [paused,setPaused]=useState(false), [saving,setSaving]=useState(false), [voice,setVoice]=useState(true);
  const [adultConsent,setAdultConsent]=useState(false), [researchActive,setResearchActive]=useState(false), [researchCount,setResearchCount]=useState(0);
  const researchActiveRef=useRef(false), researchRowsRef=useRef([]), researchSessionRef=useRef(""), researchStartedAtRef=useRef(0), researchLastSampleAtRef=useRef(0);

  const say=useCallback((words)=>{ if(!voice || !("speechSynthesis" in window))return; window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(words)); },[voice]);

  const startResearchCapture=()=>{
    if(!adultConsent || status!=="running")return;
    researchRowsRef.current=[];
    researchSessionRef.current=crypto.randomUUID();
    researchStartedAtRef.current=performance.now();
    researchLastSampleAtRef.current=0;
    researchActiveRef.current=true;
    setResearchCount(0);
    setResearchActive(true);
    setMessage("Optional local research capture enabled. Only joint-angle samples are collected.");
  };

  const markResearchRep=()=>{
    if(!researchActiveRef.current || !researchRowsRef.current.length)return;
    const latest=researchRowsRef.current[researchRowsRef.current.length-1];
    if(!latest.visible)return;
    latest.ground_truth_rep=1;
    setMessage("Manual rep label added to the latest sample.");
  };

  const exportResearchCapture=()=>{
    if(!researchRowsRef.current.length)return;
    const columns=["session_id","exercise","timestamp","angle","visible","ground_truth_rep"];
    const csv=[columns.join(","),...researchRowsRef.current.map(row=>columns.map(key=>String(row[key] ?? "")).join(","))].join("\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url;
    anchor.download="gymsense-anonymous-angle-labels.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    researchActiveRef.current=false;
    setResearchActive(false);
    setAdultConsent(false);
    setMessage("Anonymous research CSV exported to this device. Nothing was uploaded.");
  };

  const discardResearchCapture=()=>{
    researchActiveRef.current=false;
    researchRowsRef.current=[];
    setResearchActive(false);
    setResearchCount(0);
    setAdultConsent(false);
    setMessage("Research capture discarded. No data was exported or uploaded.");
  };
  const stopCamera=useCallback(()=>{ cancelAnimationFrame(rafRef.current); if(streamRef.current)streamRef.current.getTracks().forEach(t=>t.stop()); streamRef.current=null; if(videoRef.current)videoRef.current.srcObject=null; poseRef.current?.close(); poseRef.current=null; handRef.current?.close(); handRef.current=null; setStatus("idle"); },[]);
  const finish=useCallback(async()=>{
    if(!sessionRef.current || saving)return;
    setSaving(true);
    pausedRef.current=true;
    setPaused(true);
    // Freeze one snapshot so retrying after a network error never adds the
    // live counter twice. The API upserts by session + exercise name.
    if(!finishSnapshotRef.current){
      const totals={...repTotalsRef.current};
      totals[exerciseRef.current]=(totals[exerciseRef.current]||0)+repRef.current;
      finishSnapshotRef.current=totals;
    }
    try {
      for (const [exerciseName,totalReps] of Object.entries(finishSnapshotRef.current)) {
        if(totalReps>0) await api.post(`/api/sessions/${sessionRef.current}/exercises`,{exercise_name:exerciseName,reps:totalReps});
      }
      await api.post(`/api/sessions/${sessionRef.current}/finish`);
      const savedReps=Object.values(finishSnapshotRef.current).reduce((sum,value)=>sum+value,0);
      const savedExercises=Object.values(finishSnapshotRef.current).filter(value=>value>0).length;
      setMessage(`Saved ${savedReps} total reps across ${savedExercises} exercise(s) to your workout history.`);
      say("Workout session saved.");
      stopCamera(); sessionRef.current=null; setSessionId(null); finishSnapshotRef.current=null;
      await onCompleted?.();
    } catch(e) { setCameraError(e.response?.data?.detail || "Could not save this session. Check your connection and try again."); }
    finally { setSaving(false); }
  },[api,onCompleted,saving,say,stopCamera]);

  const start=useCallback(async()=>{
    setCameraError(""); setMessage("Requesting camera permission…");
    try {
      repTotalsRef.current={};
      finishSnapshotRef.current=null;
      lastRepAt.current=0;
      let session=sessions?.find(s=>s.status==="active");
      if(!session){const response=await api.post("/api/sessions");session=response.data;}
      sessionRef.current=session.id; setSessionId(session.id); repRef.current=0;setReps(0);phaseRef.current="up";phaseCandidateRef.current="";phaseCandidateSinceRef.current=0;pausedRef.current=false;setPaused(false);
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:1280},height:{ideal:720}},audio:false});
      streamRef.current=stream; videoRef.current.srcObject=stream; await videoRef.current.play();
      setStatus("loading");setMessage("Loading on-device pose and hand models…");
      const vision=await FilesetResolver.forVisionTasks(VISION_CDN);
      const createWithFallback=async (Factory,options)=>{
        try { return await Factory.createFromOptions(vision,{...options,baseOptions:{...options.baseOptions,delegate:"GPU"}}); }
        catch { return await Factory.createFromOptions(vision,{...options,baseOptions:{...options.baseOptions,delegate:"CPU"}}); }
      };
      poseRef.current=await createWithFallback(PoseLandmarker,{baseOptions:{modelAssetPath:POSE_MODEL},runningMode:"VIDEO",numPoses:1});
      handRef.current=await createWithFallback(HandLandmarker,{baseOptions:{modelAssetPath:HAND_MODEL},runningMode:"VIDEO",numHands:1});
      setStatus("running");setMessage("Camera ready. Keep your full movement area in view.");
      say("Camera ready. Start when you are comfortable.");
      rafRef.current=requestAnimationFrame(loop);
    } catch(e) {
      stopCamera();
      const failedSessionId=sessionRef.current;
      sessionRef.current=null; setSessionId(null); finishSnapshotRef.current=null;
      if(failedSessionId){
        try { await api.post(`/api/sessions/${failedSessionId}/finish`); } catch { /* keep the original camera error visible */ }
      }
      setStatus("error");
      setCameraError(e.name==="NotAllowedError"?"Camera permission was denied. Allow camera access in your browser settings.":e.name==="NotFoundError"?"No camera was found on this device.":`Could not start camera or load the vision models: ${e.message}`);
    }
  },[api,sessions,say,stopCamera]);

  const handleGesture=useCallback((name,now)=>{
    if(!name){
      lastGesture.current="";gestureSince.current=0;
      setGestureCandidate("");setGestureProgress(0);
      return;
    }
    if(name!==lastGesture.current){
      lastGesture.current=name;gestureSince.current=now;
      setGestureCandidate(name);setGestureProgress(0);
      return;
    }
    const progress=Math.min(1,(now-gestureSince.current)/1100);
    if(now-gestureUiAt.current>90){gestureUiAt.current=now;setGestureProgress(progress);}
    if(progress<1 || now-gestureCooldown.current<1800)return;
    gestureCooldown.current=now;lastGesture.current="";setGestureCandidate("");setGestureProgress(1);
    if(name==="palm"){pausedRef.current=true;phaseRef.current="up";phaseCandidateRef.current="";phaseCandidateSinceRef.current=0;setPaused(true);setGesture("Open palm · paused");setMessage("Workout paused by hand gesture.");say("Paused.");}
    if(name==="thumb"){pausedRef.current=false;setPaused(false);setGesture("Thumbs up · resumed");setMessage("Workout resumed.");say("Resumed.");}
    if(name==="victory"){repTotalsRef.current[exerciseRef.current]=(repTotalsRef.current[exerciseRef.current]||0)+repRef.current;const next=EXERCISES[(EXERCISES.indexOf(exerciseRef.current)+1)%EXERCISES.length];exerciseRef.current=next;setExercise(next);repRef.current=0;setReps(0);phaseRef.current="up";phaseCandidateRef.current="";phaseCandidateSinceRef.current=0;setGesture("Victory · next exercise");setMessage(`Switched to ${next}. Previous exercise reps will be saved when you finish.`);say(next);}
    if(name==="fist"){setGesture("Fist · saving session");setMessage("Stop gesture detected. Saving your workout.");say("Saving workout.");void finish();}
  },[say,finish]);

  const loop=useCallback(()=>{
    const video=videoRef.current,canvas=canvasRef.current;
    if(!video||!canvas||video.readyState<2||!poseRef.current||!handRef.current){rafRef.current=requestAnimationFrame(loop);return;}
    const now=performance.now();
    if(now-lastFrame.current<70){rafRef.current=requestAnimationFrame(loop);return;}
    lastFrame.current=now;
    const pose=poseRef.current.detectForVideo(video,now), hands=handRef.current.detectForVideo(video,now);
    let sampleAngle=0, sampleVisible=false;
    const ctx=canvas.getContext("2d");canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.clearRect(0,0,canvas.width,canvas.height);
    if(pose.landmarks?.[0]){
      const pts=pose.landmarks[0], draw=new DrawingUtils(ctx);
      draw.drawConnectors(pts,PoseLandmarker.POSE_CONNECTIONS,{color:"#d7ff3f",lineWidth:3});
      draw.drawLandmarks(pts,{color:"#f1f0e8",lineWidth:1,radius:3});
      if(!pausedRef.current){
        const a=exerciseAngle(pts,exerciseRef.current);
        sampleAngle=a;
        sampleVisible=a>0;
        if(a>0){
          setAngleValue(Math.round(a));
          const down=exerciseRef.current==="Squat"?a<112:exerciseRef.current==="Push-up"?a<100:a<65;
          const up=exerciseRef.current==="Squat"?a>155:exerciseRef.current==="Push-up"?a>155:a>145;
          const target=down?"down":up?"up":"";
          if(!target){
            phaseCandidateRef.current="";
            phaseCandidateSinceRef.current=0;
          } else {
            if(phaseCandidateRef.current!==target){
              phaseCandidateRef.current=target;
              phaseCandidateSinceRef.current=now;
            } else if(now-phaseCandidateSinceRef.current>=160){
              if(target==="down"&&phaseRef.current==="up")phaseRef.current="down";
              if(target==="up"&&phaseRef.current==="down"){
                phaseRef.current="up";
                if(now-lastRepAt.current>=450){
                  lastRepAt.current=now;
                  repRef.current+=1;
                  setReps(repRef.current);
                  setMessage(`Rep ${repRef.current} counted. Keep movements controlled and comfortable.`);
                  if(repRef.current%5===0)say(`${repRef.current} repetitions.`);
                }
              }
            }
          }
        } else {
          phaseCandidateRef.current="";
          phaseCandidateSinceRef.current=0;
        }
      } else {
        phaseRef.current="up";
        phaseCandidateRef.current="";
        phaseCandidateSinceRef.current=0;
      }
    } else {
      // Never complete a repetition across a tracking dropout. Require a
      // fresh, fully observed down-to-up cycle after visibility returns.
      phaseRef.current="up";
      phaseCandidateRef.current="";
      phaseCandidateSinceRef.current=0;
    }
    if(researchActiveRef.current && !pausedRef.current && now-researchLastSampleAtRef.current>=250){
      researchLastSampleAtRef.current=now;
      researchRowsRef.current.push({
        session_id:researchSessionRef.current,
        exercise:exerciseRef.current,
        timestamp:((now-researchStartedAtRef.current)/1000).toFixed(3),
        angle:sampleAngle.toFixed(2),
        visible:sampleVisible?1:0,
        ground_truth_rep:0,
      });
      setResearchCount(researchRowsRef.current.length);
    }
    if(hands.landmarks?.[0]){
      const hand=hands.landmarks[0];drawHand(ctx,hand,canvas.width,canvas.height);
      handleGesture(fingers(hand),now);
    } else handleGesture("",now);
    rafRef.current=requestAnimationFrame(loop);
  },[handleGesture,say]);

  useEffect(()=>()=>{stopCamera();poseRef.current?.close();handRef.current?.close();if("speechSynthesis"in window)window.speechSynthesis.cancel();},[stopCamera]);
  useEffect(()=>{exerciseRef.current=exercise;},[exercise]);

  return <section className="vision-layout">
    <div className="panel vision-camera-panel">
      <div className="vision-stage">
        <video ref={videoRef} className="vision-video" playsInline muted/>
        <canvas ref={canvasRef} className="vision-canvas"/>
        {status!=="running"&&<div className="vision-overlay"><div className="vision-overlay-icon">{status==="loading"?<LoaderCircle className="spin" size={30}/>:<Camera size={31}/>}</div><b>{status==="loading"?"Preparing AI models":status==="error"?"Camera unavailable":"Your private workout space"}</b><span>{status==="loading"?"Loading pose and hand tracking locally in this browser.":status==="error"?"Resolve the camera issue below and try again.":"Your camera stays on this device. No video is uploaded."}</span></div>}
        <div className="vision-live-tag"><i/>{status==="running"?"LIVE ANALYSIS":"CAMERA OFF"}</div>
        {status==="running"&&gestureCandidate&&<div className="gesture-detect-hud"><div className="gesture-detect-icon">{({palm:"✋",thumb:"👍",victory:"✌️",fist:"✊"})[gestureCandidate]}</div><div className="gesture-detect-copy"><b>{({palm:"PAUSE",thumb:"RESUME",victory:"NEXT EXERCISE",fist:"STOP & SAVE"})[gestureCandidate]}</b><span>Hold steady to confirm</span><div className="gesture-progress"><i style={{width:`${gestureProgress*100}%`}}/></div></div><span className="gesture-detect-percent">{Math.round(gestureProgress*100)}%</span></div>}
        {status==="running"&&<div className="vision-rep-badge"><span>REPS</span><b>{reps}</b></div>}
      </div>
      <div className="vision-stage-footer"><div><b>{status==="running"?"Movement tracking active":"Live movement analysis"}</b><span>{message}</span></div><span className="privacy-mini"><ShieldCheck size={14}/> On-device</span></div>
      {cameraError&&<div className="vision-error">{cameraError}</div>}
    </div>
    <div className="panel vision-control-panel">
      <div className="panel-heading"><div><h3>Workout controls</h3><p>Pose + hand tracking · processed locally</p></div><Activity size={19}/></div>
      <label className="field-label">EXERCISE</label>
      <select value={exercise} disabled={status==="running"} onChange={e=>{setExercise(e.target.value);exerciseRef.current=e.target.value;}}>{EXERCISES.map(x=><option key={x}>{x}</option>)}</select>
      <div className="vision-metrics"><div><span>REPETITIONS</span><b>{reps}</b></div><div><span>JOINT ANGLE</span><b>{angleValue?angleValue+"°":"—"}</b></div></div>
      <div className="phase-row"><span>Movement phase</span><b>{paused?"Paused":phaseRef.current==="down"?"Lowering / contracted":"Ready / extended"}</b></div>
      <div className="gesture-card"><div className="gesture-card-title"><Hand size={16}/> HAND GESTURES</div><div className="gesture-grid"><span>✋ Open palm <b>Pause</b></span><span>👍 Thumbs up <b>Resume</b></span><span>✌️ Victory <b>Next exercise</b></span><span>✊ Fist <b>Stop cue</b></span></div><small>Hold a gesture steadily; commands are debounced to reduce accidental triggers.</small><small className="gesture-current">Detected: {gesture}</small></div>
      <div className="research-capture-card">
        <div className="gesture-card-title"><ShieldCheck size={16}/> OPTIONAL RESEARCH EXPORT</div>
        <p>For consenting adults (18+) only. Captures joint-angle samples locally; no video, name, email, or account ID is included. Nothing is uploaded.</p>
        <label className="research-consent"><input type="checkbox" checked={adultConsent} disabled={researchActive} onChange={e=>setAdultConsent(e.target.checked)}/> I am 18 or older and consent to this local, anonymous research capture.</label>
        {!researchActive ? <button className="outline-btn full" disabled={!adultConsent || status!=="running"} onClick={startResearchCapture}>Start local data capture</button> : <><div className="research-count">{researchCount} anonymous samples collected</div><button className="outline-btn full" onClick={markResearchRep}>Mark completed rep</button><button className="primary-btn full" onClick={exportResearchCapture}>Export CSV & stop capture</button><button className="voice-toggle" onClick={discardResearchCapture}>Discard capture</button></>}
        <small>Only export data from adult volunteers who have freely agreed. Review labels before using any samples for model evaluation.</small>
      </div>
      <div className="vision-actions">
        {status==="running"?<><button className="outline-btn full" onClick={()=>{pausedRef.current=!pausedRef.current;setPaused(pausedRef.current);setMessage(pausedRef.current?"Workout paused.":"Workout resumed.");}}>{paused?<Play size={16}/>:<Pause size={16}/>} {paused?"Resume":"Pause"}</button><button className="primary-btn full" disabled={saving} onClick={finish}>{saving?<LoaderCircle className="spin" size={16}/>:<CircleStop size={16}/>} {saving?"Saving…":"Finish & save session"}</button></>:<button className="primary-btn full" onClick={start}><Camera size={17}/> Start camera & workout</button>}
        <button className="voice-toggle" onClick={()=>setVoice(!voice)}><Volume2 size={15}/>{voice?"Voice guidance on":"Voice guidance off"}</button>
      </div>
      <div className="vision-disclaimer"><ShieldCheck size={15}/><span>Movement estimates are informational and may be inaccurate. Use a comfortable range of motion; stop if anything feels uncomfortable. Camera video is not stored or sent to the server. Research export is optional, adult-only, and local to this browser.</span></div>
    </div>
  </section>;
}

function drawHand(ctx,landmarks,w,h){
  const chains=[[0,1,2,3,4],[0,5,6,7,8],[0,9,10,11,12],[0,13,14,15,16],[0,17,18,19,20],[5,9,13,17]];
  ctx.lineWidth=3;ctx.strokeStyle="#d7ff3f";ctx.fillStyle="#f1f0e8";
  for(const chain of chains){ctx.beginPath();chain.forEach((id,i)=>{const p=landmarks[id];if(i===0)ctx.moveTo(p.x*w,p.y*h);else ctx.lineTo(p.x*w,p.y*h);});ctx.stroke();}
  for(const p of landmarks){ctx.beginPath();ctx.arc(p.x*w,p.y*h,4,0,Math.PI*2);ctx.fill();}
}
