/* 플래시카드 '키워드 말하기' — 버전 v3 · 2026-12-29 (다른 언어로 받아 적은 결과 버리기 · 더 빨리 끝내기 · near에 + 쓰기)
   앞면의 그림을 보고 말하면, 키워드를 떠올렸는지만 알려 준다. 발음·문법·문장 전체는 보지 않는다.
   쓰는 곳: _template-flashcard-say-listen.html, _template-universal.html 과 그것으로 만든 모든 자료(카드에 keys가 있을 때만).
   원본은 Claude 폴더의 flashcard-keyword/, 학습자가 쓰는 것은 hub의 assets/flashcard-keyword.js — 두 파일은 늘 같아야 한다.
   이 파일만 고쳐 hub에 Push하면 모든 자료에 반영된다. 끄려면 ON을 false로 바꾼다.
   카드 데이터: keys:[{ w:'연락', m:['연락'] }]  w = 화면에 보여 줄 말, m = 하나라도 들리면 되는 꼴(없으면 w). 항목이 둘이면 둘 다 들려야 한다.
                near:['전화','약속+지켜']       키워드는 아니지만 그림에 맞는 말. +로 이으면 둘 다 들려야 한다. 키워드를 하나만 말했을 때도 이것이 먼저다
   템플릿이 부르는 이름(바꾸지 않는다): create(api) → { front, back, home, intro, act, stop } */
const ON = true;

const CSS = `
.slfc .kw{ width:100%; border-top:1px solid var(--g100); padding-top:1rem; display:flex; flex-direction:column; align-items:center; gap:.6rem; text-align:center; font-family:var(--eng); font-size:.86rem; line-height:1.6; color:var(--g700); }
.slfc .kw p{ margin:0; } .slfc .kw .res{ font-weight:600; color:var(--g900); } .slfc .kw .res.ok{ color:var(--ok); }
.slfc .kw .heard{ color:var(--g600); } .slfc .kw p:empty{ display:none; }`;

export function create(api) {
  if (!ON) return null;
  const { T, esc, norm, icon, SR } = api;
  if (!document.getElementById('kw-css')) { const s = document.createElement('style'); s.id = 'kw-css'; s.textContent = CSS; document.head.appendChild(s); }
  const showLog = /[?&]log\b/.test(location.search), LOG = [];   // 주소 끝에 ?log를 붙이면 [시험 기록 복사하기]가 나온다(이 창에서만, 저장·전송 없음)
  let rec = null;
  const agreed = () => !!(api.get() || {}).ok;
  const setAgreed = v => api.set({ ok: v });
  const has = c => !!(c && Array.isArray(c.keys) && c.keys.length);
  const forms = k => (k.m && k.m.length ? k.m : [k.w]).map(norm);
  const D = u => u.kw || (u.kw = {});
  const privacy = () => T('말한 것을 글자로 바꾸려고 내 목소리를 Google(크롬·엣지)이나 Apple(사파리)로 보내요.', 'To turn your speech into text, your voice is sent to Google (Chrome, Edge) or Apple (Safari).');

  /* 들린 후보들에서 키워드 찾기. 후보가 여럿이면 카드의 말이 그대로 들린 것을 보여 준다(잘못 받아 적은 조사를 보여 주지 않으려고) */
  function check(c, alts) {
    const target = norm(c.hl || ''), same = a => !!target && norm(a).includes(target);
    let best = { hit: [], text: alts[0] || '' };
    for (const a of alts) {
      const n = norm(a), hit = c.keys.filter(k => forms(k).some(w => w && n.includes(w)));
      if (hit.length > best.hit.length || (hit.length && hit.length === best.hit.length && !same(best.text) && same(a))) best = { hit, text: a };
    }
    const near = best.hit.length < c.keys.length && alts.some(a => (c.near || []).some(w => w.split('+').every(x => norm(a).includes(norm(x)))));
    return { text: best.text, hit: best.hit.map(k => k.w), ok: best.hit.length === c.keys.length, near };
  }
  /* 듣기. 브라우저마다 결과를 보내는 방법이 다르다: 말하는 도중에 '가 → 가고 → 가고 있어요'처럼 중간 결과를 보내기도 하고(크롬),
     한 문장을 여러 조각으로 나누거나 너무 일찍 끝내기도 한다. 그래서 첫 결과로 판정하지 않고, 말이 QUIET 동안 멈출 때까지 모은다. */
  const QUIET = 1800, FOUND = 900, LONGEST = 15000, AGAIN = 2;   // 키워드를 다 들었으면 FOUND만 기다린다
  const korean = t => /[가-힣]/.test(t) && !/[\u3040-\u30ff\u3400-\u9fff]/.test(t);   // 크롬이 한국어를 일본어 등으로 받아 적을 때가 있다('거의 다 왔어요' → '恋だわ')
  function stop() { const r = rec; rec = null; if (r) r.drop(); }
  function start() {
    const c = api.card(), u = api.ui(); if (!has(c) || !SR || u.flipped) return;
    const d = D(u);
    if (!agreed()) { d.ask = true; api.refresh(); return; }
    api.hush(); stop(); d.said = null; d.err = ''; d.live = '';
    const silent = () => T('소리가 안 들렸어요. 다시 말해 보세요.', 'No speech heard. Try again.');
    const broken = () => T('지금은 말하기를 쓸 수 없어요.', 'Speaking is not available right now.');
    const t0 = Date.now(), raw = [];
    let sr = null, kor = '', shown = null, before = [], now = [], again = 0, quiet = 0, last = 0, longest = 0, ending = false;
    const off = () => { clearTimeout(quiet); clearTimeout(last); clearTimeout(longest); const r = sr; sr = null; if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch (_) {} } };
    /* 조각을 이어 한 문장으로. 앞 조각을 되풀이하며 길어지는 브라우저(안드로이드)에서는 긴 것만 남긴다 */
    const join = k => [...before, ...now].map(x => x[k] || x[0]).reduce((o, t) => { if (o.length && norm(t).startsWith(norm(o[o.length - 1]))) o.pop(); o.push(t.trim()); return o; }, []).join(' ').trim();
    const alts = () => [...new Set([0, 1, 2, 3, 4].map(join))].filter(t => norm(t));
    const me = rec = { drop: off, done };
    function done() {
      if (me !== rec) return;
      let a = alts(); off(); rec = null;
      if (a.length && !a.some(korean)) {   // 끝 결과가 한국어가 아니면, 도중에 한국어로 들린 것에 키워드가 있을 때만 그것을 쓴다
        const v = kor && check(c, [kor]);
        if (v && (v.ok || v.near)) a = [kor];
        else { d.err = T('한국어로 잘 안 들렸어요. 다시 말해 보세요.', 'It did not come through as Korean. Try again.'); LOG.push({ card: c.verb || c.ko, alts: a, said: { hit: [] }, sec: ((Date.now() - t0) / 1000).toFixed(1), raw: raw.join(' → ') }); api.refresh(); return; }
      } else a = a.filter(korean).concat(a.filter(t => !korean(t)));
      if (!a.length) { d.err = silent(); api.refresh(); return; }
      d.said = check(c, a); LOG.push({ card: c.verb || c.ko, alts: a, said: d.said, sec: ((Date.now() - t0) / 1000).toFixed(1), raw: raw.join(' → ') }); api.refresh();
    }
    const fail = m => { if (me !== rec) return; if (alts().length) return done(); off(); rec = null; d.err = m; api.refresh(); };
    /* 말이 끝남: 마지막 결과를 달라고 하고, 오지 않으면 지금까지 들은 것으로 판정 */
    function end() { if (ending) return; ending = true; clearTimeout(quiet); try { sr.stop(); } catch (_) {} last = setTimeout(done, 1200); }
    me.done = end;
    function listen() {
      const r = sr = new SR();
      r.lang = 'ko-KR'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = true;
      r.onresult = e => {
        if (r !== sr) return;
        now = Array.from(e.results || [], q => Array.from(q, x => x.transcript || '')).filter(q => q.length);
        const fin = Array.from(e.results || []).every(q => q.isFinal !== false), t = join(0);
        if (korean(t)) kor = t;
        const same = t === shown, found = check(c, alts()).ok; shown = t;
        if (!same || fin) raw.push(t + (fin ? '.' : ''));
        d.live = korean(t) ? t : kor;   // 한국어로 들린 것만 화면에 보여 준다
        const el = document.getElementById('kw-live'); if (el) el.textContent = d.live;
        if (fin && (ending || found)) return done();
        if (!ending && !same) { clearTimeout(quiet); quiet = setTimeout(end, found ? FOUND : QUIET); }   // 같은 결과를 되풀이해 보내면 새 말이 아니다
      };
      r.onerror = e => {
        if (r !== sr) return; const k = e && e.error; if (k === 'no-speech' && alts().length) return;   // 끝(onend)에서 판정
        fail(k === 'not-allowed' || k === 'service-not-allowed' ? T('마이크를 쓸 수 없어요. 마이크 사용을 허용해 주세요.', 'Microphone access is blocked. Please allow it.')
          : k === 'no-speech' ? silent() : k === 'network' ? T('인터넷 연결이 필요해요.', 'This needs an internet connection.') : broken());
      };
      r.onend = () => {
        if (r !== sr) return;
        if (ending || !alts().length || again >= AGAIN) return done();
        again++; raw.push('[다시 듣기]'); before = [...before, ...now]; now = [];   // 말하는 중에 브라우저가 먼저 끝냈으면 이어서 듣는다
        try { listen(); } catch (_) { done(); }
      };
      r.start();
    }
    longest = setTimeout(end, LONGEST);
    api.refresh();
    try { listen(); } catch (_) { fail(broken()); }
  }

  const btn = (act, t, on) => `<button type="button" class="tool${on ? ' on' : ''}" data-act="kw-${act}">${t}</button>`;
  const heard = (label, t) => `<p class="heard">${label}<span lang="ko">${esc(t)}</span></p>`;
  function front(c, u) {
    if (!has(c) || !SR) return '';   // 음성 인식이 없는 브라우저(예: Firefox)에서는 보이지 않는다
    const d = D(u), v = d.said, on = !!rec; let h = '';
    if (d.ask && !agreed()) return `<p>${privacy()} ${T('써 볼까요?', 'Is that OK?')}</p><div class="row">${btn('yes', T('네, 말할게요', 'Yes, let me speak'), true)}${btn('no', T('아니요', 'No'))}</div>`;
    if (!on && d.err) h += `<p class="res">${esc(d.err)}</p>`;
    if (!on && v) {
      h += v.ok ? `<p class="res ok">${T('키워드를 떠올렸어요!', 'You found the keyword!')} <span lang="ko">${esc(v.hit.join(', '))}</span></p>`
        : v.near ? `<p class="res ok">${T('그렇게도 말할 수 있어요!', 'You can say it that way, too!')}</p><p>${T('이 카드에는 다른 키워드가 있어요. 떠올려 볼까요?', 'This card has a different keyword. Can you think of it?')}</p>`
        : v.hit.length ? `<p class="res">${T('키워드를 하나 찾았어요: ', 'You found one keyword: ')}<span lang="ko">${esc(v.hit.join(', '))}</span><br>${T('하나 더 있어요. 그림을 다시 보세요.', 'There is one more. Look at the picture again.')}</p>`
        : `<p class="res">${T('키워드는 아직 안 나왔어요. 그림을 다시 보세요.', 'Not the keyword yet. Look at the picture again.')}</p>`;
      h += heard(T('이렇게 들렸어요: ', 'We heard: '), v.text);
    }
    if (on) h += `<p class="heard" id="kw-live" lang="ko">${esc(d.live || '')}</p>`;
    h += btn('say', on ? icon.stop + ' ' + T('듣고 있어요… 멈추기', 'Listening… Stop') : icon.mic + ' ' + (v || d.err ? T('다시 말하기', 'Try again') : T('말하기', 'Speak')), on);
    if (showLog && LOG.length) h += btn('log', '시험 기록 복사하기 (' + LOG.length + ')');
    return h;
  }
  /* 뒷면: 말해 본 카드에만 키워드와 내가 한 말을 보여 준다. 말하지 않은 카드는 예전처럼 귀로 먼저 확인한다 */
  function back(c, u) {
    const v = u.kw && u.kw.said; if (!has(c) || !v) return '';
    return `<div class="kw"><p class="res${v.ok ? ' ok' : ''}">${T('키워드: ', 'Keyword: ')}<span lang="ko">${esc(c.keys.map(k => k.w).join(', '))}</span></p>${heard(T('내가 한 말: ', 'You said: '), v.text)}</div>`;
  }
  function home() {
    if (!SR) return '';
    const on = agreed(), b = (v, t) => `<button type="button" data-act="kw-set" data-v="${v}" class="${(v === 'on') === on ? 'on' : ''}">${t}</button>`;
    return `<div class="set"><span class="nm">${T('앞면에서 말하기', 'Speak on the front')}</span><div class="seg" role="group">${b('off', T('끄기', 'Off'))}${b('on', T('켜기', 'On'))}</div><span class="ds">${T('키워드를 떠올렸는지 알려 줘요.', 'Tells you whether you came up with the keyword.')} ${privacy()} ${T('꺼져 있으면 먼저 물어봐요.', 'When this is off, you will be asked first.')}</span></div>`;
  }
  function intro() {
    if (!SR) return '';
    return `<h3>${T('앞면에서 말하기', 'Speak on the front')}</h3><p>${T('그림을 보고 <b>말하기</b>를 누르세요. 키워드를 떠올렸는지만 알려 줘요. 발음이나 문법은 보지 않아요. 문장이 카드와 똑같지 않아도 괜찮아요.', 'Look at the picture and press <b>Speak</b>. It only tells you whether you came up with the keyword. It does not check pronunciation or grammar, and your sentence does not have to match the card.')} ${privacy()}</p>`;
  }
  const logText = () => '브라우저: ' + navigator.userAgent + '\n' + LOG.map((x, i) => `${i + 1}. [${x.card}] ${x.said.ok ? '키워드 떠올림' : x.said.near ? '다른 맞는 말' : x.said.hit.length ? '하나만 (' + x.said.hit.join(', ') + ')' : '아직 안 나옴'} ← ${x.alts.join(' / ')} (${x.sec}초; ${x.raw})`).join('\n');
  function act(name, el) {
    const d = D(api.ui());
    if (name === 'say') { if (rec) rec.done(); else start(); }
    else if (name === 'yes') { setAgreed(true); d.ask = false; start(); }
    else if (name === 'no') { d.ask = false; api.refresh(); }
    else if (name === 'set') { setAgreed(el.dataset.v === 'on'); api.render(); }
    else if (name === 'log') navigator.clipboard.writeText(logText()).then(() => { el.textContent = '복사했어요'; }, () => { el.textContent = '복사하지 못했어요'; });
  }
  return { front, back, home, intro, act, stop };
}
