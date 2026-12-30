/* OpenKoreanLearningLab 수업자료·플래시카드가 함께 쓰는 파일 (2026-12-30): italki 버튼 + 방문 통계(GoatCounter)
   원본은 Claude 폴더의 site-link/okll-site.js, 웹에서 쓰는 사본은 hub/assets/okll-site.js. 고치면 둘을 같게 맞춘다.
   버튼의 주소·문구·켜고 끄기는 아래 ITALKI 한 곳에서 정한다. 이 파일만 고쳐 hub에 Push하면 모든 자료에 반영된다.
   이 파일을 불러오지 못해도 버튼만 없고 수업 화면은 그대로다. */
export const ITALKI = {
  lesson: true,        // 수업자료 시작 화면의 버튼
  flashcard: true,     // 플래시카드 첫 화면·끝 화면의 글자 링크
  url: 'https://www.italki.com/teacher/3553151',   // /ko, /en을 넣지 않는다 — italki가 학습자의 언어에 맞는 화면으로 보낸다
  ko: '1:1 수업 신청', en: 'Book a lesson',   // 자료의 언어 설정을 따른다: 수업자료는 한국어만 또는 '한국어 · 영어', 플래시카드는 한국어 또는 영어 하나만
};
const STAT = { host: 'openkoreanlearninglab.github.io', to: 'https://openkoreanlearninglab.goatcounter.com/count', file: 'goatcounter-count-v2.7.0.js' };
const page = () => (location.pathname.split('/').pop() || 'lesson').replace(/\.html?$/i, '');

/* 방문 통계: 웹(hub)에서만 불러온다. 내 컴퓨터에서 열면 아무것도 하지 않는다 */
if (location.hostname === STAT.host && !document.querySelector('script[data-goatcounter]')) {
  const s = document.createElement('script');
  s.async = true; s.dataset.goatcounter = STAT.to; s.src = new URL(STAT.file, import.meta.url).href;
  document.head.appendChild(s);
}

/* 수업자료 버튼 모양: 시작 화면 카드의 '학습하기 · Study'와 같은 회색 굵은 글자. 테두리 없이 위에 가는 선만 두고, 마우스를 올리면 검은 밑줄.
   플래시카드: '사용 방법'과 같은 작은 밑줄 글자. 첫 화면(section.home)과 끝 화면(section.sum)에서만 보인다 */
const CSS = `.okll-italki-slot:not([data-kind]):not(:empty){width:100%;max-width:36rem;padding-top:26px;border-top:1px solid #f3f4f6;text-align:center}
.okll-italki-slot:not([data-kind]) .okll-italki{display:inline-block;padding-bottom:2px;border-bottom:1px solid transparent;font-size:13px;font-weight:700;color:#6b7280;text-decoration:none;transition:color .2s,border-color .2s}
.okll-italki-slot:not([data-kind]) .okll-italki:hover,.okll-italki-slot:not([data-kind]) .okll-italki:focus-visible{color:#111;border-bottom-color:#111;outline:none}
.okll-italki-slot[data-kind="flashcard"]{display:none;text-align:center;padding:0 1rem 2.5rem}
main:has(section.home) ~ .okll-italki-slot[data-kind="flashcard"],main:has(section.sum) ~ .okll-italki-slot[data-kind="flashcard"]{display:block}
.okll-italki-slot[data-kind="flashcard"] .okll-italki{font-size:.8rem;color:#6b7280;text-decoration:underline;text-decoration-color:#d1d5db;text-underline-offset:4px}
.okll-italki-slot[data-kind="flashcard"] .okll-italki:hover{color:#111;text-decoration-color:#111}
body:not(:has(.lk-lang)) .okll-italki-slot:not([data-kind]) .okll-en{display:none!important}
.okll-italki-slot .okll-en{color:inherit;font:inherit}
.okll-italki-slot:not([data-kind]) .okll-en{white-space:pre-wrap}
.okll-italki-slot[data-kind="flashcard"] .okll-en,main:has(.langbar [data-v="en"].on) ~ .okll-italki-slot[data-kind="flashcard"] .okll-ko{display:none}
main:has(.langbar [data-v="en"].on) ~ .okll-italki-slot[data-kind="flashcard"] .okll-en{display:inline}
@media print{.okll-italki-slot{display:none!important}}`;
if (!document.getElementById('okll-site-css')) { const c = document.createElement('style'); c.id = 'okll-site-css'; c.textContent = CSS; document.head.appendChild(c); }

/* 자리(.okll-italki-slot)에 버튼을 넣는다. data-kind="flashcard"면 플래시카드용 글자 링크 */
export function fill(root) {
  (root || document).querySelectorAll('.okll-italki-slot').forEach(el => {
    const kind = el.dataset.kind === 'flashcard' ? 'flashcard' : 'lesson';
    if (el.firstChild || !ITALKI[kind]) return;
    const a = document.createElement('a');
    a.href = ITALKI.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.className = 'okll-italki';
    const w = (c, t) => { const x = document.createElement('span'); x.className = c; x.textContent = t; a.appendChild(x); };
    w('okll-ko', ITALKI.ko); w('okll-en lk-en', (kind === 'lesson' ? ' · ' : '') + ITALKI.en); a.append(' ');
    const m = document.createElement('span'); m.setAttribute('aria-hidden', 'true'); m.style.cssText = 'font-size:11px;opacity:.65'; m.textContent = '↗'; a.appendChild(m);
    a.addEventListener('click', () => {
      try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: 'click-italki-' + kind + '-' + page(), title: 'italki profile button (' + kind + ')', event: true }); } catch (_) {}
    });
    el.appendChild(a);
  });
}
