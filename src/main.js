import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import JSZip from 'jszip';
import './style.css';

const $ = (selector) => document.querySelector(selector);
const state = { file:null, duration:0, ffmpeg:null, clips:[], busy:false, logs:[], objectUrl:null };
const app = $('#app');

app.innerHTML = `
<header class="topbar">
  <a class="brand" href="#"><span class="brand-mark"><i></i><i></i><i></i></span><span>MOMENT<span class="brand-accent">CUT</span></span></a>
  <div class="top-right"><span class="local-pill"><span class="pulse"></span> LOCAL PROCESSING</span><span class="version">BETA 01</span></div>
</header>
<main>
  <section class="hero">
    <div class="eyebrow"><span class="eyebrow-line"></span> AUTOMATIC VIDEO HIGHLIGHT FINDER</div>
    <h1>Find the moments.<br><span>Cut the clips.</span></h1>
    <p class="hero-copy">Turn long recordings into a folder of ready-to-share moments. MomentCut scans the audio and visuals, finds activity spikes, and cuts the clips automatically.</p>
    <div class="promise-row"><span>NO AI</span><b>·</b><span>NO CAPTIONS</span><b>·</b><span>NO MANUAL EDITING</span></div>
  </section>

  <section class="workspace">
    <div class="section-heading"><div><span class="step">01</span><h2>Choose your recording</h2></div><span class="hint">MP4 · MOV · WEBM · MKV</span></div>
    <label class="dropzone" id="dropzone">
      <input id="fileInput" type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mkv" />
      <span class="upload-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15.5v3A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      <strong id="dropTitle">Drop a video here or <em>browse files</em></strong>
      <span id="dropSub">Your file stays on this device. Nothing is uploaded.</span>
    </label>
    <div class="file-summary hidden" id="fileSummary"><div class="file-symbol">▶</div><div class="file-meta"><strong id="fileName"></strong><span id="fileInfo"></span></div><button class="text-button" id="removeFile">Remove</button></div>

    <div class="settings-panel">
      <div class="section-heading compact"><div><span class="step">02</span><h2>Clip preferences</h2></div><span class="hint">AUTOMATIC CUTTING</span></div>
      <div class="settings-grid">
        <label class="setting"><span>CLIP LENGTH</span><select id="clipLength"><option value="20">15–20 seconds</option><option value="30" selected>20–30 seconds</option><option value="45">30–45 seconds</option><option value="60">45–60 seconds</option></select></label>
        <label class="setting"><span>NUMBER OF CLIPS</span><select id="clipCount"><option value="5">Up to 5 clips</option><option value="10" selected>Up to 10 clips</option><option value="15">Up to 15 clips</option><option value="20">Up to 20 clips</option></select></label>
        <label class="setting"><span>DETECTION SENSITIVITY</span><select id="sensitivity"><option value="low">Low · strongest moments</option><option value="medium" selected>Balanced · recommended</option><option value="high">High · more moments</option></select></label>
      </div>
      <div class="method-note"><span class="method-dot"></span><span><strong>Signal-based detection</strong> · Audio energy, sudden activity and visual scene changes. No machine-learning models or AI APIs.</span></div>
    </div>

    <button class="primary-button" id="startButton" disabled><span class="button-label">Find my best moments</span><span class="button-arrow">↗</span></button>
    <div class="privacy-note"><svg viewBox="0 0 16 16" fill="none"><path d="M8 1.5 13 3.5v4c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-4l5-2Z" stroke="currentColor" stroke-width="1.2"/><path d="m5.8 7.8 1.5 1.5 3-3.1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg> Processing happens in your browser. Your video is not sent to a server.</div>
  </section>

  <section class="progress-section hidden" id="progressSection">
    <div class="progress-head"><div><span class="step">03</span><h2 id="progressTitle">Finding your moments</h2></div><span id="progressPercent">0%</span></div>
    <p id="progressMessage">Preparing the local video engine…</p>
    <div class="progress-track"><div id="progressBar"></div></div>
    <div class="progress-foot"><span id="progressStage">INITIALIZING</span><span id="progressDetail">This may take a while for long recordings.</span></div>
  </section>

  <section class="results hidden" id="resultsSection">
    <div class="results-heading"><div><span class="step">04</span><h2>Your clips</h2><p id="resultSummary">Your strongest moments are ready.</p></div><button class="zip-button" id="downloadAll" disabled>↓ Download all (.ZIP)</button></div>
    <div class="clip-grid" id="clipGrid"></div>
    <div class="results-foot"><span id="resultFootnote">Clips are cut from your original recording.</span><button class="text-button" id="startOver">Start another video ↗</button></div>
  </section>
  <div class="error-box hidden" id="errorBox" role="alert"></div>
</main>
<footer><span>© 2026 MOMENTCUT</span><span>MADE FOR LONG-FORM VIDEO</span><span>NO AI. JUST SIGNALS.</span></footer>
`;

const fileInput = $('#fileInput');
const dropzone = $('#dropzone');
const startButton = $('#startButton');
const progressSection = $('#progressSection');
const resultsSection = $('#resultsSection');
const errorBox = $('#errorBox');

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
}
function setProgress(percent, message, stage, detail='') {
  $('#progressBar').style.width = `${Math.max(0,Math.min(100,percent))}%`;
  $('#progressPercent').textContent = `${Math.round(percent)}%`;
  $('#progressMessage').textContent = message;
  $('#progressStage').textContent = stage;
  $('#progressDetail').textContent = detail;
}
function showError(message) { errorBox.textContent = message; errorBox.classList.remove('hidden'); }
function clearError() { errorBox.classList.add('hidden'); errorBox.textContent=''; }
function setBusy(value) {
  state.busy=value;
  startButton.disabled=value || !state.file;
  startButton.querySelector('.button-label').textContent=value?'Working…':'Find my best moments';
  fileInput.disabled=value;
  $('#removeFile').disabled=value;
}
function loadFile(file) {
  clearError();
  if (!file) return;
  const allowed = /\.(mp4|mov|webm|mkv)$/i.test(file.name) || file.type.startsWith('video/');
  if (!allowed) return showError('Choose an MP4, MOV, WEBM or MKV video file.');
  if (file.size > 2 * 1024 * 1024 * 1024) return showError('This browser version supports files up to 2 GB. Larger recordings need a dedicated processing server.');
  state.file=file;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl=URL.createObjectURL(file);
  const video=document.createElement('video');
  video.preload='metadata';
  video.onloadedmetadata=()=>{
    state.duration=video.duration;
    $('#fileName').textContent=file.name;
    $('#fileInfo').textContent=`${fmtTime(video.duration)} · ${(file.size/1024/1024).toFixed(1)} MB · ${video.videoWidth}×${video.videoHeight}`;
    $('#fileSummary').classList.remove('hidden');
    dropzone.classList.add('has-file');
    $('#dropTitle').textContent='Video ready';
    $('#dropSub').textContent='Choose your preferences, then let MomentCut work.';
    startButton.disabled=false;
  };
  video.onerror=()=>showError('The video metadata could not be read. Try an MP4 or MOV recording.');
  video.src=state.objectUrl;
}
fileInput.addEventListener('change',e=>loadFile(e.target.files[0]));
$('#removeFile').addEventListener('click',()=>{
  if(state.busy)return;
  state.file=null; state.duration=0; fileInput.value='';
  if(state.objectUrl)URL.revokeObjectURL(state.objectUrl);
  state.objectUrl=null; $('#fileSummary').classList.add('hidden'); dropzone.classList.remove('has-file');
  $('#dropTitle').innerHTML='Drop a video here or <em>browse files</em>';
  $('#dropSub').textContent='Your file stays on this device. Nothing is uploaded.';
  startButton.disabled=true; resultsSection.classList.add('hidden'); clearError();
});
['dragenter','dragover'].forEach(evt=>dropzone.addEventListener(evt,e=>{e.preventDefault();dropzone.classList.add('dragging')}));
['dragleave','drop'].forEach(evt=>dropzone.addEventListener(evt,e=>{e.preventDefault();dropzone.classList.remove('dragging')}));
dropzone.addEventListener('drop',e=>loadFile(e.dataTransfer.files[0]));

async function getEngine() {
  if(state.ffmpeg?.loaded)return state.ffmpeg;
  const ffmpeg=new FFmpeg();
  ffmpeg.on('progress',({progress})=>{
    if(state.busy) setProgress(20+Math.max(0,Math.min(1,progress))*65,'Extracting video moments…','CUTTING CLIPS','Encoding progress reported by FFmpeg.');
  });
  ffmpeg.on('log',({message})=>{state.logs.push(message);if(state.logs.length>200)state.logs.shift();});
  const base='https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';
  await ffmpeg.load({coreURL:await toBlobURL(`${base}/ffmpeg-core.js`,'text/javascript'),wasmURL:await toBlobURL(`${base}/ffmpeg-core.wasm`,'application/wasm')});
  state.ffmpeg=ffmpeg;
  return ffmpeg;
}

function percentile(values,p) {
  if(!values.length)return 0;
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))];
}
function scoreMoments(audio, frames, duration, settings) {
  const fps=1, audioRate=2000, audioWindow=1;
  const total=Math.max(1,Math.ceil(duration));
  const rms=[];
  for(let sec=0;sec<total;sec++){
    const start=sec*audioRate, end=Math.min(audio.length,(sec+1)*audioRate);
    let sum=0;
    for(let i=start;i<end;i++){const v=audio[i]||0;sum+=v*v;}
    rms.push(end>start?Math.sqrt(sum/(end-start)):0);
  }
  const frameSize=96*54, scene=new Array(total).fill(0);
  let previous=null;
  const frameCount=Math.floor(frames.length/frameSize);
  for(let f=0;f<frameCount;f++){
    const current=frames.subarray(f*frameSize,(f+1)*frameSize);
    if(previous){
      let diff=0;
      for(let i=0;i<frameSize;i+=3)diff+=Math.abs(current[i]-previous[i]);
      scene[f]=diff/(Math.ceil(frameSize/3)*255);
    }
    previous=current;
  }
  const r95=Math.max(percentile(rms,.95),.0001);
  const r50=percentile(rms,.5);
  const s95=Math.max(percentile(scene,.95),.0001);
  const sensitivity={low:.72,medium:.52,high:.34}[$('#sensitivity').value];
  const combined=[];
  for(let t=0;t<total;t++){
    const local=[rms[t-1]||0,rms[t]||0,rms[t+1]||0];
    const mean=local.reduce((a,b)=>a+b,0)/3;
    const peak=Math.max(...local);
    const audioScore=Math.min(1,(mean/r95)*.65+(peak/r95)*.35);
    const spike=Math.min(1,Math.max(0,(rms[t]-r50)/(r95-r50||1)));
    const visualScore=Math.min(1,(scene[t]||0)/s95);
    combined[t]=audio.length ? audioScore*.68+spike*.17+visualScore*.15 : visualScore;
  }
  const clipLen=Number($('#clipLength').value);
  const maxClips=Number($('#clipCount').value);
  const radius=Math.max(3,Math.round(clipLen*.22));
  const candidates=[];
  for(let t=2;t<total-2;t++){
    let sum=0,peak=0,count=0;
    for(let k=Math.max(0,t-radius);k<=Math.min(total-1,t+radius);k++){sum+=combined[k];peak=Math.max(peak,combined[k]);count++;}
    const score=(sum/count)*.72+peak*.28;
    if(score>=sensitivity)candidates.push({time:t,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const selected=[];
  for(const c of candidates){
    const start=Math.max(0,c.time-clipLen*.36);
    const end=Math.min(duration,start+clipLen);
    if(end-start<Math.min(8,clipLen*.6))continue;
    const overlaps=selected.some(x=>{
      const overlap=Math.max(0,Math.min(end,x.end)-Math.max(start,x.start));
      return overlap/Math.min(end-start,x.end-x.start)>.35;
    });
    if(!overlaps)selected.push({start,end,score:c.score,peak:c.time});
    if(selected.length>=maxClips)break;
  }
  return selected.sort((a,b)=>a.start-b.start);
}

async function analyzeAndCut() {
  if(!state.file||state.busy)return;
  clearError(); resultsSection.classList.add('hidden'); progressSection.classList.remove('hidden'); setBusy(true);
  state.clips=[];
  try {
    const ffmpeg=await getEngine();
    setProgress(5,'Loading your recording into the local engine…','PREPARING','The file is processed locally in your browser.');
    const ext=(state.file.name.split('.').pop()||'mp4').toLowerCase();
    const safeExt=['mp4','mov','webm','mkv'].includes(ext)?ext:'mp4';
    const inputName=`source.${safeExt}`;
    await ffmpeg.writeFile(inputName,new Uint8Array(await state.file.arrayBuffer()));
    setProgress(10,'Measuring audio activity…','ANALYZING AUDIO','Scanning for energy peaks and changes.');
    await ffmpeg.exec(['-i',inputName,'-vn','-ac','1','-ar','2000','-f','f32le','audio.raw']);
    const audioBytes=await ffmpeg.readFile('audio.raw');
    const audio=new Float32Array(audioBytes.buffer,audioBytes.byteOffset,Math.floor(audioBytes.byteLength/4));
    await ffmpeg.deleteFile('audio.raw');
    setProgress(18,'Scanning visual scene changes…','ANALYZING VIDEO','Sampling one low-resolution frame per second.');
    await ffmpeg.exec(['-i',inputName,'-vf','fps=1,scale=96:54:flags=fast_bilinear,format=gray','-an','-f','rawvideo','frames.raw']);
    const frameBytes=await ffmpeg.readFile('frames.raw');
    await ffmpeg.deleteFile('frames.raw');
    setProgress(20,'Ranking the strongest moments…','RANKING HIGHLIGHTS','Combining audio and visual activity scores.');
    const frames=new Uint8Array(frameBytes.buffer,frameBytes.byteOffset,frameBytes.byteLength);
    const picks=scoreMoments(audio,frames,state.duration);
    if(!picks.length)throw new Error('No strong moments were detected. Try High sensitivity or a recording with more activity.');
    const clips=[];
    for(let i=0;i<picks.length;i++){
      const pick=picks[i];
      const output=`moment-${String(i+1).padStart(2,'0')}.${safeExt}`;
      setProgress(20+(i/picks.length)*65,`Cutting clip ${i+1} of ${picks.length}…`,'CUTTING CLIPS',`${fmtTime(pick.start)} – ${fmtTime(pick.end)}`);
      const args=['-ss',pick.start.toFixed(2),'-i',inputName,'-t',(pick.end-pick.start).toFixed(2),'-map','0:v:0?','-map','0:a:0?','-c','copy','-avoid_negative_ts','make_zero',output];
      const code=await ffmpeg.exec(args);
      if(code!==0)continue;
      const data=await ffmpeg.readFile(output);
      if(data.byteLength>0){
        const blob=new Blob([data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)],{type:state.file.type||'video/mp4'});
        clips.push({blob,url:URL.createObjectURL(blob),name:output,start:pick.start,end:pick.end,score:pick.score});
      }
      await ffmpeg.deleteFile(output);
    }
    await ffmpeg.deleteFile(inputName);
    if(!clips.length)throw new Error('The video could not be cut with its current codec. Try an H.264 MP4 recording.');
    state.clips=clips;
    renderClips();
    setProgress(100,'Your clips are ready.','COMPLETE',`${clips.length} clip${clips.length===1?'':'s'} created.`);
    $('#progressTitle').textContent='Processing complete';
    $('#resultSummary').textContent=`${clips.length} clips cut from your recording · ${fmtTime(state.duration)} analyzed`;
    $('#resultFootnote').textContent='Cuts use stream-copy mode for speed; exact start points may align to the nearest keyframe.';
    resultsSection.classList.remove('hidden');
    $('#downloadAll').disabled=false;
  } catch(error) {
    console.error(error);
    showError(error.message||'Something went wrong while processing this video.');
    setProgress(0,'Processing stopped.','ERROR','Check the file format and available device memory.');
  } finally { setBusy(false); }
}

function renderClips(){
  const grid=$('#clipGrid');grid.innerHTML='';
  state.clips.forEach((clip,index)=>{
    const card=document.createElement('article');card.className='clip-card';
    const video=document.createElement('video');video.src=clip.url;video.controls=true;video.preload='metadata';video.playsInline=true;
    const info=document.createElement('div');info.className='clip-info';
    const title=document.createElement('strong');title.textContent=`Moment ${String(index+1).padStart(2,'0')}`;
    const time=document.createElement('span');time.textContent=`${fmtTime(clip.start)} — ${fmtTime(clip.end)}`;
    info.append(title,time);
    const download=document.createElement('a');download.className='clip-download';download.href=clip.url;download.download=clip.name;download.textContent='↓ Save clip';
    card.append(video,info,download);grid.append(card);
  });
}
startButton.addEventListener('click',analyzeAndCut);
$('#downloadAll').addEventListener('click',async()=>{
  if(!state.clips.length)return;
  const button=$('#downloadAll');button.disabled=true;button.textContent='Preparing ZIP…';
  try{
    const zip=new JSZip();state.clips.forEach((clip)=>zip.file(clip.name,clip.blob));
    const blob=await zip.generateAsync({type:'blob',compression:'STORE'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='momentcut-clips.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){showError('Could not create the ZIP file. Download clips individually instead.');}
  button.disabled=false;button.textContent='↓ Download all (.ZIP)';
});
$('#startOver').addEventListener('click',()=>{
  state.clips.forEach(c=>URL.revokeObjectURL(c.url));state.clips=[];
  resultsSection.classList.add('hidden');progressSection.classList.add('hidden');
  $('#progressTitle').textContent='Finding your moments';setProgress(0,'Preparing the local video engine…','INITIALIZING');
  window.scrollTo({top:0,behavior:'smooth'});
});
