import { useCallback, useEffect, useRef, useState } from "react";
import { FilesetResolver, PoseLandmarker, HandLandmarker, DrawingUtils } from "@mediapipe/tasks-vision";
import { Activity, Camera, CameraOff, Check, CircleStop, Hand, LoaderCircle, Pause, Play, RefreshCw, ShieldCheck, Sparkles, Volume2 } from "lucide-react";
import { advanceRepCounter, createRepCounterState } from "../utils/repCounter.js";
import { advanceHoldTimer } from "../utils/holdTimer.js";
import { assessPoseVisibility } from "../utils/trackingQuality.js";
import { getAngleCue } from "../utils/movementCue.js";
import { EXERCISE_CATEGORIES, EXERCISES, DEFAULT_EXERCISE, getExercise, getExerciseCapability, getCameraGuidance, exerciseMetric, exerciseMetricsBySide } from "../utils/exerciseCatalog.js";

const VISION_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20/wasm";
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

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
  const poseRef=useRef(null), handRef=useRef(null), rafRef=useRef(0), lastFrame=useRef(0), loopRef=useRef(null);
  const repCounterRef=useRef(createRepCounterState()), sideCounterRef=useRef({left:createRepCounterState(),right:createRepCounterState()}), sideHistoryRef=useRef({left:[],right:[]}), angleHistoryRef=useRef([]), lastGesture=useRef(""), gestureSince=useRef(0), gestureCooldown=useRef(0), gestureUiAt=useRef(0);
  const repRef=useRef(0), sideRepsRef=useRef({left:0,right:0}), repTotalsRef=useRef({}), holdElapsedRef=useRef(0), holdLastFrameRef=useRef(0), holdTotalsRef=useRef({}), finishSnapshotRef=useRef(null), sessionRef=useRef(null), sessionStartedAtRef=useRef(0), exerciseRef=useRef(DEFAULT_EXERCISE), pausedRef=useRef(false);
  const [exercise,setExercise]=useState(DEFAULT_EXERCISE), [reps,setReps]=useState(0), [sideReps,setSideReps]=useState({left:0,right:0});
  const [status,setStatus]=useState("idle"), [message,setMessage]=useState("Choose an exercise and start your session.");
  const [cameraError,setCameraError]=useState(""), [gesture,setGesture]=useState("None"), [gestureCandidate,setGestureCandidate]=useState(""), [gestureProgress,setGestureProgress]=useState(0);
  const [angleValue,setAngleValue]=useState(0), [holdSeconds,setHoldSeconds]=useState(0), [sessionId,setSessionId]=useState(null), [trackingQuality,setTrackingQuality]=useState({level:"unavailable",score:0,message:"Waiting for pose landmarks."}), [movementCue,setMovementCue]=useState({title:"Waiting for tracking",detail:"Movement cues appear when the selected landmarks are visible."});
  const trackingUiAt=useRef(0);
  const [paused,setPaused]=useState(false), [saving,setSaving]=useState(false), [voice,setVoice]=useState(true), [completionSummary,setCompletionSummary]=useState(null), [sessionElapsedSeconds,setSessionElapsedSeconds]=useState(0);

  const say=useCallback((words)=>{ if(!voice || !("speechSynthesis" in window))return; window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(words)); },[voice]);

  const stopCamera=useCallback(()=>{ cancelAnimationFrame(rafRef.current); if(streamRef.current)streamRef.current.getTracks().forEach(t=>t.stop()); streamRef.current=null; if(videoRef.current)videoRef.current.srcObject=null; poseRef.current?.close(); poseRef.current=null; handRef.current?.close(); handRef.current=null; setStatus("idle"); },[]);
  const finish=useCallback(async()=>{
    if(!sessionRef.current || saving)return;
    setSaving(true);
    pausedRef.current=true;
    setPaused(true);
    // Freeze one snapshot so retrying after a network error never adds the
    // live counter twice. The API upserts by session + exercise name.
    if(!finishSnapshotRef.current){
      const names=new Set([...Object.keys(repTotalsRef.current),...Object.keys(holdTotalsRef.current),exerciseRef.current]);
      const records={};
      for(const name of names){
        const reps=(repTotalsRef.current[name]||0)+(name===exerciseRef.current?repRef.current:0);
        const duration=(holdTotalsRef.current[name]||0)+(name===exerciseRef.current?Math.floor(holdElapsedRef.current/1000):0);
        if(reps>0||duration>0)records[name]={reps,duration_seconds:duration||null};
      }
      finishSnapshotRef.current=records;
    }
    try {
      for (const [exerciseName,metrics] of Object.entries(finishSnapshotRef.current)) {
        await api.post(`/api/sessions/${sessionRef.current}/exercises`,{exercise_name:exerciseName,...metrics});
      }
      await api.post(`/api/sessions/${sessionRef.current}/finish`);
      const savedReps=Object.values(finishSnapshotRef.current).reduce((sum,value)=>sum+value.reps,0);
      const savedSeconds=Object.values(finishSnapshotRef.current).reduce((sum,value)=>sum+(value.duration_seconds||0),0);
      const savedExercises=Object.keys(finishSnapshotRef.current).length;
      const records=Object.entries(finishSnapshotRef.current).map(([name,metrics])=>({name,reps:metrics.reps||0,holdSeconds:metrics.duration_seconds||0}));
      setCompletionSummary({records,totalReps:savedReps,totalHoldSeconds:savedSeconds,exerciseCount:savedExercises,durationSeconds:Math.max(0,Math.floor((Date.now()-sessionStartedAtRef.current)/1000))});
      setMessage(`Saved ${savedReps} reps and ${savedSeconds}s of holds across ${savedExercises} exercise(s) to your workout history.`);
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
      sideCounterRef.current={left:createRepCounterState(),right:createRepCounterState()};
      sideHistoryRef.current={left:[],right:[]};
      setSideReps({left:0,right:0});sideRepsRef.current={left:0,right:0};
      holdTotalsRef.current={};
      holdElapsedRef.current=0;holdLastFrameRef.current=0;setHoldSeconds(0);
      finishSnapshotRef.current=null;
      let session=sessions?.find(s=>s.status==="active");
      if(!session){const response=await api.post("/api/sessions");session=response.data;}
      sessionRef.current=session.id; setSessionId(session.id); repRef.current=0;setReps(0);repCounterRef.current=createRepCounterState();angleHistoryRef.current=[];lastFrame.current=0;setAngleValue(0);pausedRef.current=false;setPaused(false);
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
      sessionStartedAtRef.current=Date.now();setSessionElapsedSeconds(0);
      setStatus("running");setMessage("Camera ready. Keep your full movement area in view.");
      say("Camera ready. Start when you are comfortable.");
      rafRef.current=requestAnimationFrame(loopRef.current);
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
    if(name==="palm"){pausedRef.current=true;holdLastFrameRef.current=0;repCounterRef.current=createRepCounterState();sideCounterRef.current={left:createRepCounterState(),right:createRepCounterState()};sideHistoryRef.current={left:[],right:[]};angleHistoryRef.current=[];setPaused(true);setGesture("Open palm · paused");setMessage("Workout paused by hand gesture.");say("Paused.");}
    if(name==="thumb"){pausedRef.current=false;setPaused(false);setGesture("Thumbs up · resumed");setMessage("Workout resumed.");say("Resumed.");}
    if(name==="victory"){repTotalsRef.current[exerciseRef.current]=(repTotalsRef.current[exerciseRef.current]||0)+repRef.current;holdTotalsRef.current[exerciseRef.current]=(holdTotalsRef.current[exerciseRef.current]||0)+Math.floor(holdElapsedRef.current/1000);holdElapsedRef.current=0;holdLastFrameRef.current=0;setHoldSeconds(0);const currentIndex=EXERCISES.findIndex(item=>item.name===exerciseRef.current);const next=EXERCISES[(currentIndex+1)%EXERCISES.length].name;exerciseRef.current=next;setExercise(next);repRef.current=0;setReps(0);setSideReps({left:0,right:0});sideRepsRef.current={left:0,right:0};sideCounterRef.current={left:createRepCounterState(),right:createRepCounterState()};sideHistoryRef.current={left:[],right:[]};repCounterRef.current=createRepCounterState();angleHistoryRef.current=[];setGesture("Victory · next exercise");setMessage(`Switched to ${next}. Previous exercise reps will be saved when you finish.`);say(next);}
    if(name==="fist"){setGesture("Fist · saving session");setMessage("Stop gesture detected. Saving your workout.");say("Saving workout.");void finish();}
  },[say,finish]);

  const loop=useCallback(()=>{
    const video=videoRef.current,canvas=canvasRef.current;
    if(!video||!canvas||video.readyState<2||!poseRef.current||!handRef.current){rafRef.current=requestAnimationFrame(loop);return;}
    const now=performance.now();
    if(now-lastFrame.current<70){rafRef.current=requestAnimationFrame(loop);return;}
    lastFrame.current=now;
    const pose=poseRef.current.detectForVideo(video,now), hands=handRef.current.detectForVideo(video,now);
    if(canvas.width!==video.videoWidth||canvas.height!==video.videoHeight){canvas.width=video.videoWidth;canvas.height=video.videoHeight;}
    const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);
    if(pose.landmarks?.[0]){
      const pts=pose.landmarks[0], draw=new DrawingUtils(ctx);
      if(now-trackingUiAt.current>=250){
        trackingUiAt.current=now;
        const selected=getExercise(exerciseRef.current);
        const quality=assessPoseVisibility(pts,selected.metric);
        setTrackingQuality(quality);
        setMovementCue(getAngleCue(exerciseMetric(pts,exerciseRef.current),selected,quality.level));
      }
      draw.drawConnectors(pts,PoseLandmarker.POSE_CONNECTIONS,{color:"#d7ff3f",lineWidth:3});
      draw.drawLandmarks(pts,{color:"#f1f0e8",lineWidth:1,radius:3});
      if(!pausedRef.current){
        const selectedExercise=getExercise(exerciseRef.current);
        const rawAngle=exerciseMetric(pts,exerciseRef.current);
        if(selectedExercise.mode==="hold"){
          const inRange=rawAngle>=selectedExercise.minAngle&&rawAngle<=selectedExercise.maxAngle;
          const nextHold=advanceHoldTimer(
            { elapsedMs: holdElapsedRef.current, lastFrameAt: holdLastFrameRef.current },
            now,
            inRange && rawAngle > 0 && !pausedRef.current
          );
          holdElapsedRef.current=nextHold.elapsedMs;
          holdLastFrameRef.current=nextHold.lastFrameAt;
          const displayedHoldSeconds=Math.floor(holdElapsedRef.current/1000);
          setHoldSeconds(current=>current===displayedHoldSeconds?current:displayedHoldSeconds);
          setAngleValue(rawAngle>0?Math.round(rawAngle):0);
          repCounterRef.current=createRepCounterState();
        } else {
          holdLastFrameRef.current=0;
        if(rawAngle>0){angleHistoryRef.current.push(rawAngle);if(angleHistoryRef.current.length>5)angleHistoryRef.current.shift();}else{angleHistoryRef.current=[];setAngleValue(0);}
        const sorted=[...angleHistoryRef.current].sort((a,b)=>a-b);
        const a=sorted.length?sorted[Math.floor(sorted.length/2)]:0;
        if(a>0)setAngleValue(Math.round(a));
        const {down,up,trackSides}=getExercise(exerciseRef.current);
        if(trackSides){
          const sideAngles=exerciseMetricsBySide(pts,exerciseRef.current);
          const nextCounts={...sideRepsRef.current};
          for(const side of ["left","right"]){
            const angle=sideAngles[side];
            const history=sideHistoryRef.current[side];
            if(angle>0){history.push(angle);if(history.length>5)history.shift();}else history.length=0;
            const samples=[...history].sort((x,y)=>x-y);
            const filtered=samples.length?samples[Math.floor(samples.length/2)]:0;
            const result=advanceRepCounter(sideCounterRef.current[side],filtered,now,{down,up},filtered>0);
            sideCounterRef.current[side]=result.state;
            if(result.counted)nextCounts[side]+=1;
          }
          if(nextCounts.left!==sideRepsRef.current.left||nextCounts.right!==sideRepsRef.current.right){
            const gained=(nextCounts.left-sideRepsRef.current.left)+(nextCounts.right-sideRepsRef.current.right);
            sideRepsRef.current=nextCounts;
            repRef.current+=gained;
            setSideReps(nextCounts);
            setReps(repRef.current);
            setMessage(`Side estimates · Left ${nextCounts.left}, Right ${nextCounts.right}. Counts are experimental.`);
            if(repRef.current>0&&repRef.current%5===0)say(`${repRef.current} repetitions.`);
          }
        } else {
          const result=advanceRepCounter(repCounterRef.current,a,now,{down,up},a>0);
          repCounterRef.current=result.state;
          if(result.counted){
            repRef.current+=1;
            setReps(repRef.current);
            setMessage(`Rep ${repRef.current} counted. Keep movements controlled and comfortable.`);
            if(repRef.current%5===0)say(`${repRef.current} repetitions.`);
          }
        }
        }
      } else {
        repCounterRef.current=advanceRepCounter(repCounterRef.current,0,now,{},false).state;
      }
    } else {
      // Require a fresh, fully observed movement cycle after tracking loss.
      // Clear the smoothing buffer too, so old angles cannot leak into the
      // next detected frame after the person returns to camera view.
      angleHistoryRef.current=[];
      if(now-trackingUiAt.current>=250){
        trackingUiAt.current=now;
        setTrackingQuality({level:"unavailable",score:0,message:"No pose detected. Move fully into the camera frame."});
        setMovementCue({title:"Tracking unavailable",detail:"Move fully into the camera frame to restore angle-based cues."});
      }
      sideHistoryRef.current={left:[],right:[]};sideCounterRef.current={left:createRepCounterState(),right:createRepCounterState()};
      holdLastFrameRef.current=0;
      setAngleValue(0);
      repCounterRef.current=advanceRepCounter(repCounterRef.current,0,now,{},false).state;
    }
    if(hands.landmarks?.[0]){
      const hand=hands.landmarks[0];drawHand(ctx,hand,canvas.width,canvas.height);
      handleGesture(fingers(hand),now);
    } else handleGesture("",now);
    rafRef.current=requestAnimationFrame(loop);
  },[handleGesture,say]);
  loopRef.current=loop;

  useEffect(()=>()=>{stopCamera();poseRef.current?.close();handRef.current?.close();if("speechSynthesis"in window)window.speechSynthesis.cancel();},[stopCamera]);
  useEffect(()=>{exerciseRef.current=exercise;},[exercise]);
  useEffect(()=>{
    if(!sessionId||status!=="running")return;
    const update=()=>setSessionElapsedSeconds(Math.max(0,Math.floor((Date.now()-sessionStartedAtRef.current)/1000)));
    update();
    const timer=setInterval(update,1000);
    return ()=>clearInterval(timer);
  },[sessionId,status]);

  const sessionTotalReps=Object.values(repTotalsRef.current).reduce((sum,value)=>sum+value,0)+repRef.current;
  const sessionTotalHoldSeconds=Object.values(holdTotalsRef.current).reduce((sum,value)=>sum+value,0)+Math.floor(holdElapsedRef.current/1000);
  const sessionExerciseCount=new Set([...Object.keys(repTotalsRef.current),...Object.keys(holdTotalsRef.current),...(sessionTotalReps||sessionTotalHoldSeconds?[exercise]:[])]).size;

  return <><section className="vision-layout">
    <div className="panel vision-camera-panel">
      <div className="vision-stage">
        <video ref={videoRef} className="vision-video" playsInline muted/>
        <canvas ref={canvasRef} className="vision-canvas"/>
        {status!=="running"&&<div className="vision-overlay"><div className="vision-overlay-icon">{status==="loading"?<LoaderCircle className="spin" size={30}/>:<Camera size={31}/>}</div><b>{status==="loading"?"Preparing AI models":status==="error"?"Camera unavailable":"Your private workout space"}</b><span>{status==="loading"?"Loading pose and hand tracking locally in this browser.":status==="error"?"Resolve the camera issue below and try again.":"Your camera stays on this device. No video is uploaded."}</span></div>}
        <div className="vision-live-tag"><i/>{status==="running"?"LIVE ANALYSIS":"CAMERA OFF"}</div>
        {status==="running"&&gestureCandidate&&<div className="gesture-detect-hud"><div className="gesture-detect-icon">{({palm:"✋",thumb:"👍",victory:"✌️",fist:"✊"})[gestureCandidate]}</div><div className="gesture-detect-copy"><b>{({palm:"PAUSE",thumb:"RESUME",victory:"NEXT EXERCISE",fist:"STOP & SAVE"})[gestureCandidate]}</b><span>Hold steady to confirm</span><div className="gesture-progress"><i style={{width:`${gestureProgress*100}%`}}/></div></div><span className="gesture-detect-percent">{Math.round(gestureProgress*100)}%</span></div>}
        {status==="running"&&<div className="vision-rep-badge"><span>{getExercise(exercise).mode==="hold"?"HOLD":"REPS"}</span><b>{getExercise(exercise).mode==="hold"?holdSeconds+"s":reps}</b></div>}
      </div>
      <div className="vision-stage-footer"><div><b>{status==="running"?"Movement tracking active":"Live movement analysis"}</b><span>{message}</span></div><span className="privacy-mini"><ShieldCheck size={14}/> On-device</span></div>
      {cameraError&&<div className="vision-error">{cameraError}</div>}
    </div>
    <div className="panel vision-control-panel">
      <div className="panel-heading"><div><h3>Workout controls</h3><p>Pose + hand tracking · processed locally</p></div><Activity size={19}/></div>
      {sessionId&&<div className="progress-kpis" style={{gridTemplateColumns:"repeat(2,minmax(0,1fr))",margin:"0 0 18px"}}><div className="progress-kpi"><span>SESSION TIME</span><b>{Math.floor(sessionElapsedSeconds/60)}:{String(sessionElapsedSeconds%60).padStart(2,"0")}</b><small>{paused?"Timer continues while paused":"Elapsed time"}</small></div><div className="progress-kpi"><span>EXERCISES</span><b>{sessionExerciseCount}</b><small>With recorded activity</small></div><div className="progress-kpi"><span>SESSION REPS</span><b>{sessionTotalReps.toLocaleString()}</b><small>Experimental estimates</small></div><div className="progress-kpi"><span>SESSION HOLDS</span><b>{Math.floor(sessionTotalHoldSeconds/60)}m {sessionTotalHoldSeconds%60}s</b><small>Estimated hold time</small></div></div>}
      <label className="field-label">EXERCISE</label>
      <select value={exercise} disabled={status==="running"} onChange={e=>{setExercise(e.target.value);exerciseRef.current=e.target.value;setSideReps({left:0,right:0});sideRepsRef.current={left:0,right:0};sideHistoryRef.current={left:[],right:[]};sideCounterRef.current={left:createRepCounterState(),right:createRepCounterState()};angleHistoryRef.current=[];repCounterRef.current=createRepCounterState();holdElapsedRef.current=0;holdLastFrameRef.current=0;setHoldSeconds(0);setAngleValue(0);}}>{EXERCISE_CATEGORIES.map(group=><optgroup key={group.name} label={group.name}>{group.items.map(item=><option key={item.name} value={item.name}>{item.name} · {item.mode==="hold"?"HOLD ESTIMATE":"REP ESTIMATE"}</option>)}</optgroup>)}</select>
      <div className={`tracking-quality tracking-${trackingQuality.level}`} role="status" aria-live="polite"><span className="tracking-quality-dot"/><div><b>{trackingQuality.level==="clear"?"LANDMARKS CLEAR":trackingQuality.level==="partial"?"PARTIAL VISIBILITY":trackingQuality.level==="limited"?"LIMITED TRACKING":"TRACKING UNAVAILABLE"}</b><small>{trackingQuality.message}</small></div></div>
      <div className="exercise-guidance"><b>{getExercise(exercise).view} camera view recommended</b><div className="camera-setup"><span><strong>Height</strong>{getCameraGuidance(exercise).height}</span><span><strong>Position</strong>{getCameraGuidance(exercise).position}</span><span><strong>Framing</strong>{getCameraGuidance(exercise).framing}</span></div><span><strong>{getExerciseCapability(exercise).label}</strong> · Uses a visible {getExerciseCapability(exercise).metricLabel} as a proxy.</span><span>{getExerciseCapability(exercise).limitation}</span><small>{getExerciseCapability(exercise).output}. This does not verify complete exercise technique, equipment setup, load, balance, or safety. Secure the camera outside your movement area.</small></div>
      {getExercise(exercise).trackSides&&<div className="side-rep-split"><span>LEFT <b>{sideReps.left}</b></span><span>RIGHT <b>{sideReps.right}</b></span><small>Independent side estimates · experimental</small></div>}
      <div className="movement-cue" role="status" aria-live="polite"><div><b>{movementCue.title}</b><span>{movementCue.detail}</span></div><small>Experimental joint-angle cue only — not a form or safety assessment.</small></div>
      <div className="vision-metrics"><div><span>{getExercise(exercise).mode==="hold"?"VALID HOLD TIME":"REPETITIONS"}</span><b>{getExercise(exercise).mode==="hold"?holdSeconds+"s":reps}</b></div><div><span>JOINT ANGLE</span><b>{angleValue?angleValue+"°":"—"}</b></div></div>
      <div className="phase-row"><span>Movement phase</span><b>{paused?"Paused":getExercise(exercise).trackSides?"Left / right tracked independently (experimental)":getExercise(exercise).mode==="hold"?(holdLastFrameRef.current?"In angle range":"Waiting for angle range"):repCounterRef.current.phase==="down"?"Lowering / contracted":"Ready / extended"}</b></div>
      <div className="gesture-card"><div className="gesture-card-title"><Hand size={16}/> HAND GESTURES</div><div className="gesture-grid"><span>✋ Open palm <b>Pause</b></span><span>👍 Thumbs up <b>Resume</b></span><span>✌️ Victory <b>Next exercise</b></span><span>✊ Fist <b>Stop cue</b></span></div><small>Hold a gesture steadily; commands are debounced to reduce accidental triggers.</small><small className="gesture-current">Detected: {gesture}</small></div>
      <div className="vision-actions">
        {status==="running"?<><button className="outline-btn full" onClick={()=>{pausedRef.current=!pausedRef.current;if(pausedRef.current){holdLastFrameRef.current=0;repCounterRef.current=createRepCounterState();sideCounterRef.current={left:createRepCounterState(),right:createRepCounterState()};sideHistoryRef.current={left:[],right:[]};angleHistoryRef.current=[];}setPaused(pausedRef.current);setMessage(pausedRef.current?"Workout paused.":"Workout resumed.");}}>{paused?<Play size={16}/>:<Pause size={16}/>} {paused?"Resume":"Pause"}</button><button className="primary-btn full" disabled={saving} onClick={finish}>{saving?<LoaderCircle className="spin" size={16}/>:<CircleStop size={16}/>} {saving?"Saving…":"Finish & save session"}</button></>:<button className="primary-btn full" onClick={start}><Camera size={17}/> Start camera & workout</button>}
        <button className="voice-toggle" onClick={()=>setVoice(!voice)}><Volume2 size={15}/>{voice?"Voice guidance on":"Voice guidance off"}</button>
      </div>
      <div className="vision-disclaimer"><ShieldCheck size={15}/><span>Movement estimates are informational and may be inaccurate. Use a comfortable range of motion; stop if anything feels uncomfortable. Camera video is processed locally and is not stored or sent to the server.</span></div>
    </div>
  </section>
  {completionSummary&&<div role="dialog" aria-modal="true" aria-labelledby="workout-summary-title" style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(5,8,5,.82)",backdropFilter:"blur(10px)",display:"grid",placeItems:"center",padding:20}}><div className="panel" style={{width:"min(560px,100%)",maxHeight:"85vh",overflowY:"auto",padding:24,border:"1px solid #48533e",boxShadow:"0 24px 90px #0009"}}><div className="eyebrow"><Activity size={14}/> SESSION COMPLETE</div><h2 id="workout-summary-title" style={{margin:"10px 0 4px"}}>Workout saved.</h2><p className="muted" style={{marginTop:0}}>Here’s a summary of the records saved to your account.</p><div className="progress-kpis" style={{gridTemplateColumns:"repeat(2,minmax(0,1fr))",margin:"18px 0"}}><div className="progress-kpi"><span>SESSION DURATION</span><b>{Math.floor(completionSummary.durationSeconds/60)}m {completionSummary.durationSeconds%60}s</b></div><div className="progress-kpi"><span>EXERCISES</span><b>{completionSummary.exerciseCount}</b></div><div className="progress-kpi"><span>REP ESTIMATES</span><b>{completionSummary.totalReps.toLocaleString()}</b></div><div className="progress-kpi"><span>TIMED HOLDS</span><b>{Math.floor(completionSummary.totalHoldSeconds/60)}m {completionSummary.totalHoldSeconds%60}s</b></div></div><h3 style={{marginBottom:10}}>Exercise breakdown</h3>{completionSummary.records.length?<div className="archive-list">{completionSummary.records.map(record=><div className="archive-row" key={record.name}><div className="archive-info"><b>{record.name}</b><span>{record.reps>0?`${record.reps} rep estimate${record.reps===1?"":"s"}`:"No rep record"}</span></div><div className="archive-total"><b>{record.holdSeconds>0?`${record.holdSeconds}s hold`:"—"}</b></div></div>)}</div>:<p className="muted">No exercise metrics were recorded in this session.</p>}<p className="tiny-note" style={{marginTop:14}}>Rep and hold values are experimental estimates and may be inaccurate.</p><button className="primary-btn full" style={{marginTop:12}} onClick={()=>setCompletionSummary(null)}>Done</button></div></div>}
  </>;
}

function drawHand(ctx,landmarks,w,h){
  const chains=[[0,1,2,3,4],[0,5,6,7,8],[0,9,10,11,12],[0,13,14,15,16],[0,17,18,19,20],[5,9,13,17]];
  ctx.lineWidth=3;ctx.strokeStyle="#d7ff3f";ctx.fillStyle="#f1f0e8";
  for(const chain of chains){ctx.beginPath();chain.forEach((id,i)=>{const p=landmarks[id];if(i===0)ctx.moveTo(p.x*w,p.y*h);else ctx.lineTo(p.x*w,p.y*h);});ctx.stroke();}
  for(const p of landmarks){ctx.beginPath();ctx.arc(p.x*w,p.y*h,4,0,Math.PI*2);ctx.fill();}
}
