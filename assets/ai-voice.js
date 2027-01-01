/* ai-voice — 수업자료의 표현·예문·질문을 AI 음성으로 듣기. 소리는 두 가지다.
     ① 미리 만든 음성(Google AI Studio): hub-media에 올려 둔 파일. 누르면 바로 나온다.
     ② Supertonic 3: 학습자가 원할 때만 약 200MB를 받아 그 자리에서 읽는다.
   버전 v1 · 2026-12-29
   원본: Claude 폴더의 ai-voice/ai-voice.js · 학습자가 쓰는 파일: hub의 assets/ai-voice.js (둘은 늘 같아야 한다)
   켜고 끄기는 아래 RULES 한 곳에서 한다. 이 파일만 고쳐 hub에 Push하면 모든 자료에 반영되고, 수업자료는 고치지 않는다.
   자료 안의 AI_VOICE: 'auto' = RULES를 따름(기본) · true = 늘 켬 · false = 늘 끔(이 파일도 불러오지 않음).
   읽는 법 바꾸기: 그 자료의 AI_VOICE_SAY 또는 아래 SAY.
   기록: speech-test-source/example-voice/README.md · 안내 창에 'AI가 만든 소리'라는 말을 꼭 둔다(Supertonic 사용 조건). */
const VoiceKit = (function () {
  const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
  const PART = { tts: { id: 'open-world-group/Supertonic-3-ONNX', mb: 200 } };
  const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5']; // F 여성, M 남성
  // 모델은 따로 도는 일꾼에서 실행한다. 일꾼을 { type: 'module' }로 만들면 file://에서 크롬이 막는다.
  const JOB = `let T,m,kind;
self.onmessage=async e=>{const d=e.data;try{
 if(d.type==="load"){T=await import(d.lib);kind=d.kind;const f={};
  const progress_callback=p=>{if(p.status!=="progress"||!p.total)return;f[p.file]=[p.loaded,p.total];let a=0,b=0;for(const k in f){a+=f[k][0];b+=f[k][1];}self.postMessage({type:"progress",a,b});};
  let g=null;try{g=self.navigator.gpu&&await navigator.gpu.requestAdapter();}catch(x){}
  let device;const f16=!!(g&&g.features.has("shader-f16"));for(;;){device=g?"webgpu":"wasm";try{
  if(kind==="tts")m=await T.pipeline("text-to-speech",d.id,{device,dtype:g?(f16?"fp16":"fp32"):{text_encoder:"fp32",latent_denoiser:"q8",voice_decoder:"fp32"},progress_callback});
  else m=await T.pipeline("automatic-speech-recognition",d.id,{device,dtype:g?{encoder_model:f16?"fp16":"fp32",decoder_model_merged:"q4"}:"q8",progress_callback});break;}catch(x){if(!g)throw x;g=null;}}
  self.postMessage({type:"ready",device});return;}
 if(kind==="tts"){
  const s=d.text.match(/[^.!?…]+[.!?…]*\\s*/g)||[d.text],c=[];for(const x of s){if(c.length&&(c[c.length-1]+x).length<=110)c[c.length-1]+=x;else c.push(x);}
  const o=[];let r=44100;for(const x of c){if(!/[0-9A-Za-z가-힣]/.test(x))continue;
   const a=await m("<ko>"+x.trim()+"</ko>",{speaker_embeddings:"https://huggingface.co/"+d.id+"/resolve/main/voices/"+d.voice+".bin",num_inference_steps:8,speed:d.speed||1});
   r=a.sampling_rate;o.push(a.audio,new Float32Array(r*.15|0));}
  const n=o.reduce((a,x)=>a+x.length,0),w=new Int16Array(n);let p=0;for(const x of o)for(const v of x)w[p++]=Math.max(-1,Math.min(1,v))*32767;
  self.postMessage({type:"done",job:d.job,pcm:w,rate:r},[w.buffer]);
 }else{const o=await m(d.audio,{language:"korean",task:"transcribe",chunk_length_s:30});self.postMessage({type:"done",job:d.job,text:o.text.trim()});}
}catch(x){self.postMessage({type:"error",job:d.job,message:String(x&&x.message||x)});}};`;
  const kit = {}; Object.keys(PART).forEach(k => { kit[k] = { s: 'none', jobs: {}, n: 0 }; });

  /* 내려받은 파일은 브라우저 저장 공간에 있다. 같은 주소(origin)의 페이지끼리 함께 쓴다 */
  async function files(k) { const c = await caches.open('transformers-cache'); return [c, (await c.keys()).filter(r => r.url.includes('/' + PART[k].id + '/'))]; }
  async function saved(k) { try { return (await files(k))[1].length > 0; } catch (e) { return false; } }
  function release(k) { const q = kit[k]; if (q.w) q.w.terminate(); q.w = null; q.s = 'none'; q.p = null; if (q.stop) { const f = q.stop; q.stop = null; f(new Error('released')); } const j = Object.values(q.jobs); q.jobs = {}; j.forEach(x => x.no(new Error('released'))); } // 메모리만 비운다. 받은 파일은 남는다
  async function wipe(k) { release(k); try { const [c, a] = await files(k); await Promise.all(a.map(r => c.delete(r))); } catch (e) {} } // 받은 파일까지 지운다

  /* 준비하기: 처음에는 내려받고, 다음부터는 저장된 파일을 연다. onProgress(받은 MB, 전체 MB) */
  function prepare(k, onProgress) {
    const q = kit[k]; if (q.p) return q.p;
    q.s = 'load';
    q.p = new Promise((ok, no) => {
      const fail = m => { q.stop = null; release(k); no(new Error(m)); }; q.stop = no;
      try { q.w = new Worker(URL.createObjectURL(new Blob([JOB], { type: 'text/javascript' }))); } catch (e) { fail(e.message); return; }
      q.w.onerror = e => { e.preventDefault(); fail(e.message || '브라우저가 막음'); };
      q.w.onmessage = e => {
        const m = e.data;
        if (m.type === 'progress') { if (onProgress) onProgress(Math.round(m.a / 1e6), Math.round(m.b / 1e6)); }
        else if (m.type === 'ready') { q.s = 'ready'; q.stop = null; ok(m.device); }
        else if (m.job) { const j = q.jobs[m.job]; delete q.jobs[m.job]; if (j) m.type === 'done' ? j.ok(m) : j.no(new Error(m.message)); }
        else if (m.type === 'error') fail(m.message);
      };
      q.w.postMessage({ type: 'load', kind: k, id: PART[k].id, lib: LIB });
    });
    return q.p;
  }
  function ask(k, o, move) { const q = kit[k]; if (q.s !== 'ready') return Promise.reject(new Error('not-ready')); return new Promise((ok, no) => { const job = ++q.n; q.jobs[job] = { ok, no }; q.w.postMessage(Object.assign({ job, id: PART[k].id }, o), move || []); }); }

  function wavHead(n, rate) { const h = new DataView(new ArrayBuffer(44)), w = (o, s) => { for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i)); }; w(0, 'RIFF'); h.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, n, true); return h.buffer; }
  async function speak(text, voice, speed) { const a = await ask('tts', { text, speed, voice: VOICES.includes(voice) ? voice : 'F1' }); return new Blob([wavHead(a.pcm.byteLength, a.rate), a.pcm], { type: 'audio/wav' }); } // 글 → WAV Blob
  return { PART, VOICES, prepare, speak, saved, release, wipe, state: k => kit[k].s };
})();

/* ===== 어느 자료에서 켤까 — 자료 이름은 .html 없이 적는다 =====
   recorded에 있는 자료: ① 미리 만든 음성을 쓴다. hub-media의 lessons/<자료 이름>/voice/에 음성 파일과 voice.json을 먼저 올린다.
                         voice.json = { "글": "파일이름.m4a", … }. 여기 있는 글에만 버튼이 나온다. 글이 바뀌면 그 버튼만 없어진다.
   그 밖의 자료: ② Supertonic을 on → levels → all 순서로 정한다. recorded와 on에 모두 있으면 둘 다 쓴다(파일이 없는 글만 Supertonic).
   off에 있는 자료: ①②를 모두 끈다.
   예) recorded: ['a2plus-comfort-food'], levels: ['a1', 'a2plus'] */
const RULES = {
  off: [],
  recorded: ['a2plus-small-talk'],
  on: [],
  levels: [],       // 'a1' 'a1plus' 'a2' 'a2plus' 'b1' 'b1plus' 'b2' 'b2plus' 'c1' 'c1plus' 'c2'
  all: true,        // 나머지 모두 Supertonic 켜기 (2027-01-01 사용자 결정으로 켬)
};
export function allowed(name, rules) {   // → { rec: ①, sup: ② }
  const r = rules || RULES, lv = (/^(a1|a2|b1|b2|c1|c2)(plus)?(?=-)/.exec(name) || [''])[0];
  if (r.off.includes(name)) return { rec: false, sup: false };
  const rec = r.recorded.includes(name);
  return { rec, sup: r.on.includes(name) || (!rec && (r.levels.includes(lv) || r.all === true)) };
}
const MEDIA = 'https://openkoreanlearninglab.github.io/hub-media/lessons/';
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(typeof location === 'object' ? location.hostname : '');
async function readList(base) {   // 미리 만든 음성 목록. 없거나 읽지 못하면 빈 목록
  try {
    const q = await fetch(base + 'voice.json', { cache: 'no-cache' }); if (!q.ok) return new Map();
    return new Map(Object.entries(await q.json()).filter(([t, f]) => t && /^[\w.-]+\.(m4a|mp3|wav)$/.test(f)).map(([t, f]) => [t.trim(), base + f]));
  } catch (e) { return new Map(); }
}
/* 내 컴퓨터 미리 보기에서는 Claude 폴더의 ai-voice/voice/<자료 이름>/ 을 먼저 본다. 거기 있으면 RULES에 적기 전에도 들어 볼 수 있다 */
async function recorded(name, on) {
  const n = encodeURIComponent(name);
  if (LOCAL && name) { const m = await readList(new URL('voice/' + n + '/', import.meta.url).href); if (m.size) return m; }
  return on ? readList(MEDIA + n + '/voice/') : new Map();
}

/* 수업자료가 부르는 곳. opt = { name: 자료 이름, force: RULES와 상관없이 Supertonic 켜기, say: { 글: 읽을 말 }, en: 영어 안내도 보이기 } → { button(글), note(무엇을, 덧붙일 말), choice(글) }, 꺼진 자료면 null */
export async function create(opt) {
  opt = opt || {};
  const use = allowed(opt.name || ''), sup = use.sup || !!opt.force, rec = await recorded(opt.name || '', use.rec);
  if (!sup && !rec.size) return null;
  const L = (k, e) => (opt.en ? k + ' · ' + e : k);
  const SAY = Object.assign({ 'MZ세대': '엠지 세대', 'MZ세대는 사진을 많이 찍어요.': '엠지 세대는 사진을 많이 찍어요.', "이 음식을 '비빔밥'이라고 해요.": '이 음식을 비빔밥이라고 해요.', '-라고 해요': '라고 해요' }, opt.say || {});
  const VOICE = 'M2', SPEED = 0.8, REST = 180000;   // REST: 3분 동안 쓰지 않으면 메모리를 비운다(받은 파일은 그대로)
  const FLAG = 'exv-ready';                          // 끝까지 받은 적이 있는지만 저장한다
  const PICK = 'exv-voice', TRY = '안녕하세요. 오늘은 날씨가 좋아요.';   // 고른 목소리는 이 브라우저에 저장한다
  const NAMES = ['M1', 'M2', 'M3', 'M4', 'M5', 'F1', 'F2', 'F3', 'F4', 'F5'].map(v => [v, L((v[0] === 'M' ? '남자 ' : '여자 ') + v[1], (v[0] === 'M' ? 'Male ' : 'Female ') + v[1])]);
  let voice = VOICE; try { const v = localStorage.getItem(PICK); if (NAMES.some(n => n[0] === v)) voice = v; } catch (e) {}
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const flag = v => { try { if (v === undefined) return localStorage.getItem(FLAG) === '1'; v ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG); } catch (e) {} return false; };
  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  const say = t => {   // 읽을 말. ''이면 버튼을 넣지 않는다('-ㄹ/을 때', 영어가 섞인 말처럼 그대로 읽기 어려운 것)
    t = String(t || '').trim(); if (t in SAY) return SAY[t];
    const s = t.replace(/^-/, '').replace(/\([一-龥]+\)/g, '').replace(/[‘’“”"'「」『』《》〈〉]/g, '').replace(/%/g, '퍼센트').replace(/\s+/g, ' ').trim();
    return /^[가-힣0-9\s.,?!…]+$/.test(s) && /[가-힣]/.test(s) ? s : '';
  };
  const st = { s: 'none', a: 0, b: 0, err: '', done: '', sure: false, key: '', busy: false };   // s: none | load | ready
  const made = new Map(), au = new Audio(); let box = null, want = '', rest = 0, turn = 0;

  const css = document.createElement('style');
  css.textContent = `.exv{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;margin:-10px 0 -10px 2px;vertical-align:middle;border-radius:50%;color:#4b5563;background:none;border:0;cursor:pointer}
.exv:hover,.exv.on{color:#111;background:#e5e7eb}.exv:focus-visible,.exv-d button:focus-visible,.exv-n button:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
.exv.wait svg{animation:exv 1s ease-in-out infinite alternate}@keyframes exv{to{opacity:.25}}@media(prefers-reduced-motion:reduce){.exv.wait svg{animation:none;opacity:.4}}
.exv-n{margin-top:12px;font-size:13px;color:#4b5563}.exv-n button{font:inherit;min-height:40px;padding:0 8px;color:#111;text-decoration:underline;text-underline-offset:3px;background:none;border:0;cursor:pointer}
.exv-d{width:min(440px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;margin:auto;padding:24px;border:1px solid #d1d5db;border-radius:8px;background:#fff;color:#1a1a1a;font-size:15px;line-height:1.6;word-break:keep-all}
.exv-d::backdrop{background:rgba(0,0,0,.4)}.exv-d h3{margin:0 0 12px;font-size:19px;font-weight:700}.exv-d h4{margin:20px 0 4px;font-size:15px;font-weight:700}.exv-d p{margin:0 0 8px}.exv-d small{display:block;font-size:13px;line-height:1.5;color:#4b5563}
.exv-d .bs{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.exv-d button{font:inherit;min-height:44px;padding:0 16px;border:1px solid #9ca3af;border-radius:6px;background:#fff;color:#111;cursor:pointer}.exv-d button.m{background:#111;border-color:#111;color:#fff}.exv-d .vo{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0 16px}.exv-d select{font:inherit;min-height:44px;padding:0 8px;border:1px solid #9ca3af;border-radius:6px;background:#fff;color:#111}.exv-d select:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}.exv-d progress{width:100%;height:10px;accent-color:#111}.exv-d .er{color:#b91c1c}
@media print{.exv,.exv-n,.exv-d{display:none!important}}`;
  document.head.appendChild(css);

  const key = t => String(t || '').trim(), has = t => rec.has(key(t)) || (sup && !!say(t));   // 소리를 낼 수 있는 글인가
  const button = t => (has(t) ? `<button type="button" class="exv${st.key === t ? (st.busy ? ' wait' : ' on') : ''}" data-exv="${esc(t)}" aria-label="${L('듣기', 'Listen')}: ${esc(t)}">${ICON}</button>` : '');
  const note = (what, more) => '<p class="exv-n font-sans">' + (what || '표현과 예문을') + ' AI 음성으로 들을 수 있어요.' + (sup ? ' <button type="button" data-exv-open>' + L('듣기 설정', 'Audio settings') + '</button>' : '') + (more ? '<br><span data-exv-more>' + more + '</span>' : '') + '</p>';
  const paint = () => document.querySelectorAll('.exv').forEach(b => { const me = b.dataset.exv === st.key; b.classList.toggle('on', me && !st.busy); b.classList.toggle('wait', me && st.busy); });

  const choose = again => `<div class="vo"><label for="exv-v"><b>${L('목소리', 'Voice')}</b></label><select id="exv-v">${NAMES.map(([v, t]) => `<option value="${v}"${v === voice ? ' selected' : ''}>${t}</option>`).join('')}</select>${again ? '<button data-exv-act="try">' + L('들어 보기', 'Try') + '</button>' : ''}</div>`;
  const two = (k, e) => `<p>${k}${opt.en ? `<small>${e}</small>` : ''}</p>`;
  function body() {
    const has = flag() || st.s === 'ready';
    let h = '<h3 id="exv-t">AI 음성으로 듣기' + (opt.en ? ' <small>Listen with an AI voice</small>' : '') + '</h3>';
    if (st.err) h += `<p class="er" role="alert">${esc(st.err)}</p>`;
    if (st.done) h += `<p role="status">${st.done}</p>`;
    if (st.s === 'load') return h + `<p id="exv-mb" aria-live="off">준비하고 있어요…</p><progress max="100" value="0" aria-label="받는 중"></progress>${two('다 받을 때까지 이 페이지를 닫지 마세요.', 'Please keep this page open until it finishes.')}<div class="bs"><button data-exv-act="cancel">${L('그만두기', 'Cancel')}</button></div>`;
    if (st.sure) return h + two('받은 음성 파일을 지울까요? 다른 수업자료에서도 들을 수 없게 돼요. 다시 들으려면 약 200MB를 다시 받아야 해요.', 'Delete the audio files? Listening will stop working in the other lessons too. To listen again, you will need to download about 200MB.') + '<div class="bs"><button class="m" data-exv-act="wipe">' + L('지우기', 'Delete') + '</button><button data-exv-act="keep">' + L('그대로 두기', 'Keep') + '</button></div>';
    if (!has) return h + two('AI 음성 파일을 한 번 받으면 표현, 예문, 질문을 들을 수 있어요. 크기는 약 <b>200MB</b>예요. Wi-Fi에서 받으세요.', 'Download the AI voice once (about 200MB) to listen. Please use Wi-Fi.')
      + two('나중에 이 창에서 지울 수 있어요.', 'You can delete it here at any time.')
      + two('소리는 사람이 아니라 AI(Supertonic 3)가 만들어요. 발음이 조금 이상할 때도 있어요.', 'The voice is AI (Supertonic 3), not a person. It may sometimes sound a little off.')
      + choose(false) + '<div class="bs"><button class="m" data-exv-act="load">' + L('받기', 'Download') + '</button><button data-exv-act="close">' + L('닫기', 'Close') + '</button></div>';
    return h + two('들을 준비가 됐어요. 글 옆의 소리 버튼을 누르세요.', 'Ready. Press the speaker button next to the text.')
      + choose(true) + two('소리는 사람이 아니라 AI(Supertonic 3)가 만들어요.', 'The voice is AI (Supertonic 3), not a person.')
      + '<h4>' + L('저장 공간이 부족하면', 'Need more space?') + '</h4>'
      + two('받은 파일(약 200MB)은 창을 닫아도 이 브라우저에 남아 있어요. 필요 없으면 아래 버튼으로 지우세요.', 'The files (about 200MB) stay in this browser after you close the page. Use the button below to delete them.')
      + '<div class="bs"><button data-exv-act="ask">' + L('받은 파일 지우기', 'Delete files') + '</button><button class="m" data-exv-act="close">' + L('닫기', 'Close') + '</button></div>';
  }
  function draw() { if (!box) return; box.innerHTML = body(); }
  function open() {
    if (!box) {
      box = document.createElement('dialog'); box.className = 'exv-d font-sans'; box.setAttribute('aria-labelledby', 'exv-t'); document.body.appendChild(box);
      box.addEventListener('click', e => { e.stopPropagation(); if (e.target === box && st.s !== 'load') { box.close(); return; } const b = e.target.closest('[data-exv-act]'); if (b) act(b.dataset.exvAct); });
      box.addEventListener('change', e => { if (e.target.id !== 'exv-v') return; voice = e.target.value; try { localStorage.setItem(PICK, voice); } catch (x) {} halt(); if (flag() || st.s === 'ready') play(TRY); });
      box.addEventListener('close', () => { st.err = st.done = ''; st.sure = false; if (st.s !== 'load') want = ''; });
    }
    draw(); if (!box.open) box.showModal();
  }
  function progress(a, b) {
    if (!box) return; const p = box.querySelector('progress'), q = box.querySelector('#exv-mb');
    if (p) p.value = b ? a / b * 100 : 0; if (q) q.textContent = a >= b ? '여는 중이에요…' : `${a} / ${b}MB 받았어요.`;
  }
  async function ready() {   // 받아 둔 파일이 있으면 열기만 하고, 없으면 받는다
    if (st.s === 'ready') return; st.s = 'load'; st.err = st.done = ''; draw();
    try { await VoiceKit.prepare('tts', progress); st.s = 'ready'; flag(true); }
    catch (e) { st.s = 'none'; if (e.message !== 'released') st.err = L('준비하지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요.', 'Could not load. Check your connection and try again.'); throw e; }
    finally { draw(); }
  }
  async function act(a) {
    if (a === 'close') box.close();
    else if (a === 'load') { const t = want; try { await ready(); if (t) { want = ''; if (box.open) box.close(); play(t); } } catch (e) {} }
    else if (a === 'try') play(TRY);
    else if (a === 'cancel') { want = ''; VoiceKit.release('tts'); }
    else if (a === 'ask') { st.sure = true; draw(); }
    else if (a === 'keep') { st.sure = false; draw(); }
    else if (a === 'wipe') { halt(); clearTimeout(rest); await VoiceKit.wipe('tts'); made.forEach(u => URL.revokeObjectURL(u)); made.clear(); flag(false); st.s = 'none'; st.sure = false;
      st.done = (await VoiceKit.saved('tts')) ? L('지우지 못한 파일이 있어요. 브라우저 설정에서 이 사이트의 데이터를 지워 주세요.', 'Some files remain. Please clear this site’s data in your browser settings.') : L('지웠어요.', 'Deleted.'); draw(); }
  }
  function halt() { turn++; au.pause(); st.key = ''; st.busy = false; paint(); }
  function idle() { clearTimeout(rest); rest = setTimeout(() => { if (st.s === 'ready' && !st.busy) { VoiceKit.release('tts'); st.s = 'none'; draw(); } }, REST); }
  async function play(t) {
    halt(); const me = turn, v = voice, file = rec.get(key(t)), k = v + t; st.key = t; st.busy = true; paint();
    try {
      if (!file && !made.has(k)) {
        if (st.s === 'none') await ready();
        const b = await VoiceKit.speak(say(t), v, SPEED); if (!made.has(k)) made.set(k, URL.createObjectURL(b)); idle();
      }
      if (me !== turn) return;
      au.src = file || made.get(k); await au.play(); if (me === turn) { st.busy = false; paint(); }
    } catch (e) {
      if (me !== turn || e.name === 'AbortError') return; halt();
      if (e.name === 'NotAllowedError') return;   // 준비가 오래 걸려 브라우저가 자동 재생을 막음 — 한 번 더 누르면 나온다
      if (file) return;   // 음성 파일을 읽지 못함(인터넷 연결 등). 버튼은 그대로 두어 다시 누를 수 있다
      if (!st.err) st.err = L('소리를 만들지 못했어요. 다시 해 보세요.', 'Could not play. Please try again.'); open();
    }
  }
  au.onended = () => { st.key = ''; paint(); };
  document.addEventListener('click', async e => {
    const o = e.target.closest && e.target.closest('[data-exv-say]');   // 퀴즈 보기: 고르는 동작은 그대로 두고 소리만 더한다. 받지 않은 학습자에게는 안내 창을 띄우지 않는다
    if (o) { const t = o.dataset.exvSay; if (rec.has(key(t))) play(t); else if (has(t) && st.s !== 'load' && (st.s === 'ready' || made.has(voice + t) || (flag() && await VoiceKit.saved('tts')))) play(t); return; }
    const c = e.target.closest && e.target.closest('.exv,[data-exv-open]'); if (!c) return; e.preventDefault(); e.stopPropagation();
    if (!c.dataset.exv) { open(); return; }
    const t = c.dataset.exv; if (st.key === t) { halt(); return; }
    if (rec.has(key(t))) { play(t); return; }
    if (st.s === 'load') { if (!flag()) { want = t; open(); } return; }
    if (made.has(voice + t) || st.s === 'ready') { play(t); return; }
    const have = flag() && await VoiceKit.saved('tts'); if (have) play(t); else { flag(false); want = t; open(); }
  }, true);
  document.addEventListener('play', e => { if (e.target !== au && st.key) halt(); }, true);   // 다른 소리나 동영상을 틀면 멈춘다
  const choice = t => (has(t) ? ` data-exv-say="${esc(t)}"` : '');
  return { button, note, choice, L };
}
