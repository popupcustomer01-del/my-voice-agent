// 話しかけるだけで動くAIエージェント（ブラウザの音声認識と読み上げで動く。APIキー不要）
const $ = (id) => document.getElementById(id);
let cfg, data = {}, weatherNow = null;
let recog = null, active = false, speaking = false, wantRun = false;

const STYLE = {
  'やさしい': { pre: '', end: 'です。', greet: 'はい、どうしましたか？', none: 'ごめんなさい、それはまだ覚えていません。' },
  '元気':     { pre: '', end: 'だよ！', greet: 'はーい、なになに？', none: 'ごめん、それはまだできないんだ！' },
  '執事':     { pre: 'かしこまりました。', end: 'でございます。', greet: 'お呼びでしょうか。', none: '申し訳ございません、そのご用件はまだ承れません。' },
  'クール':   { pre: '', end: '。', greet: '用件は？', none: 'それはまだ無理。' },
};
const st = () => STYLE[cfg.personality] || STYLE['やさしい'];
const jt = (hm) => { const [h, m] = hm.split(':').map(Number); return m ? `${h}時${m}分` : `${h}時`; };
const on = (k) => (cfg.panels || []).includes(k);
const can = (k) => (cfg.skills || []).includes(k);

async function getJSON(p) { const r = await fetch(p, { cache: 'no-store' }); if (!r.ok) throw new Error(p); return r.json(); }

async function load() {
  try { cfg = await getJSON('agent.config.json'); } catch { cfg = await getJSON('agent.config.sample.json'); }
  for (const k of ['schedule', 'meetings', 'mail', 'codex-tasks']) { try { data[k] = await getJSON(`data/${k}.json`); } catch { data[k] = { items: [] }; } }
  document.title = `${cfg.name} | AIエージェント`;
  $('agentName').textContent = cfg.name;
  const w = cfg.wake || {};
  $('wakeHint').textContent = w.mode === 'button' ? '起動ボタンを押して話しかけてください'
    : `「${w.word}」と話しかけてください` + (w.mode === 'both' ? '（ボタンでもOK）' : '');
  $('startBtn').style.display = w.mode === 'word' ? 'none' : '';
  $('note').textContent = '予定・会議・メールはサンプルです。data/ のファイルを書き換えるか、Codexに相談してつないでください。';
  if (on('天気')) await loadWeather();
  render(); tick(); setInterval(tick, 1000);
  setupVoice();
}

function tick() {
  const d = new Date();
  $('clock').textContent = d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = d.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
}

const WCODE = { 0: '快晴', 1: '晴れ', 2: '晴れ時々くもり', 3: 'くもり', 45: '霧', 48: '霧', 51: '小雨', 53: '小雨', 55: '雨', 61: '雨', 63: '雨', 65: '強い雨', 71: '雪', 73: '雪', 75: '大雪', 80: 'にわか雨', 81: 'にわか雨', 82: '激しいにわか雨', 95: '雷雨' };
async function loadWeather() {
  const w = cfg.weather || {};
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${w.latitude}&longitude=${w.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=1`;
    const j = await (await fetch(u)).json();
    weatherNow = { temp: Math.round(j.current.temperature_2m), text: WCODE[j.current.weather_code] || '—',
      max: Math.round(j.daily.temperature_2m_max[0]), min: Math.round(j.daily.temperature_2m_min[0]), rain: j.daily.precipitation_probability_max[0] };
  } catch { weatherNow = null; }
}

function panel(title, inner) { return `<div class="panel"><h3>${title}</h3>${inner}</div>`; }
function render() {
  const L = [], R = [];
  if (on('予定')) L.push(panel('今日の予定', `<ul>${data.schedule.items.map(i => `<li><span class="t">${i.time}</span>${i.title}</li>`).join('')}</ul>`));
  if (on('会議')) L.push(panel('会議', `<ul>${data.meetings.items.map(i => `<li><span class="t">${i.time}</span>${i.title}<span style="opacity:.6;margin-left:auto">${i.place || ''}</span></li>`).join('')}</ul>`));
  if (on('メール')) R.push(panel(`メール（未読 ${data.mail.items.filter(i => i.unread).length}件）`, `<ul>${data.mail.items.map(i => `<li class="${i.unread ? 'unread' : ''}">${i.from}：${i.subject}</li>`).join('')}</ul>`));
  if (on('Codexの進み具合')) R.push(panel('Codexの進み具合', `<ul>${data['codex-tasks'].items.map(i => `<li class="task"><div class="row"><span>${i.title}</span><span class="t" style="text-align:right">${i.progress}%</span></div><span class="bar"><i style="width:${i.progress}%"></i></span></li>`).join('')}</ul>`));
  if (on('天気')) R.push(panel(`天気（${(cfg.weather || {}).city || ''}）`, weatherNow
    ? `<div class="weather">${weatherNow.text}　${weatherNow.temp}℃</div><div style="opacity:.75">最高 ${weatherNow.max}℃ ／ 最低 ${weatherNow.min}℃ ／ 降水 ${weatherNow.rain}%</div>` : '<div style="opacity:.6">取得できませんでした</div>'));
  const memos = JSON.parse(localStorage.getItem('memos') || '[]');
  if (can('メモ') && memos.length) R.push(panel('メモ', `<ul>${memos.slice(-4).map(m => `<li>${m}</li>`).join('')}</ul>`));
  $('left').innerHTML = L.join(''); $('right').innerHTML = R.join('');
}

// ---- 答える ----
function answer(text) {
  const s = st(); const t = text.replace(/\s/g, '');
  if (/予定|スケジュール/.test(t) && can('予定')) {
    const it = data.schedule.items; return `${s.pre}今日の予定は${it.length}件${s.end}` + it.map(i => `${jt(i.time)}から${i.title}`).join('、') + '。';
  }
  if (/会議|ミーティング|打ち合わせ/.test(t) && can('会議')) {
    const now = new Date().toTimeString().slice(0, 5); const n = data.meetings.items.find(i => i.time >= now) || data.meetings.items[0];
    return n ? `${s.pre}次の会議は${jt(n.time)}から、${n.title}${s.end}` : `今日の会議はありません${s.end}`;
  }
  if (/メール/.test(t) && can('メール')) {
    const u = data.mail.items.filter(i => i.unread); return u.length ? `${s.pre}未読メールは${u.length}件${s.end}` + u.map(i => `${i.from}から「${i.subject}」`).join('、') + '。' : `未読メールはありません${s.end}`;
  }
  if (/進み具合|進捗|作業|コーデックス|Codex/i.test(t) && can('進み具合')) {
    return `${s.pre}今の作業は` + data['codex-tasks'].items.map(i => `${i.title}が${i.progress}パーセント`).join('、') + `${s.end}`;
  }
  if (/天気|気温|雨/.test(t) && can('天気')) {
    return weatherNow ? `${s.pre}${(cfg.weather || {}).city}は今${weatherNow.text}、${weatherNow.temp}度。最高${weatherNow.max}度、降水確率${weatherNow.rain}パーセント${s.end}` : `天気を取得できませんでした${s.end}`;
  }
  const m = t.match(/メモして(.+)|(.+)をメモ/);
  if (m && can('メモ')) {
    const memo = (m[1] || m[2]).replace(/^[、,]/, ''); const a = JSON.parse(localStorage.getItem('memos') || '[]'); a.push(memo);
    localStorage.setItem('memos', JSON.stringify(a)); render(); return `${s.pre}「${memo}」をメモしました。`;
  }
  if (/時間|何時/.test(t)) return `今は${new Date().getHours()}時${new Date().getMinutes()}分${s.end}`;
  if (/ありがとう/.test(t)) return cfg.personality === '執事' ? 'お役に立てて光栄です。' : 'どういたしまして！';
  return s.none;
}

// ---- 声 ----
function say(text) {
  return new Promise((res) => {
    $('reply').textContent = text;
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ja-JP'; u.rate = 1.05;
    const v = speechSynthesis.getVoices().find(v => v.lang === 'ja-JP'); if (v) u.voice = v;
    // 自分の声を聞き取らないよう、話している間は聞くのを止める
    speaking = true; document.body.classList.add('speaking'); if (recog) { try { recog.abort(); } catch {} }
    u.onend = u.onerror = () => { speaking = false; document.body.classList.remove('speaking');
      setTimeout(() => { if (wantRun && recog) { try { recog.start(); } catch {} } }, 300); res(); };
    speechSynthesis.speak(u);
  });
}

function setupVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('status').textContent = 'このブラウザは音声認識に対応していません（Chrome か Edge で開いてください）'; return; }
  recog = new SR(); recog.lang = 'ja-JP'; recog.continuous = true; recog.interimResults = true;
  // 「アリス」「ありす」のように、かなの違いで聞き逃さないよう、ひらがなにそろえて比べる
  const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const w = cfg.wake || {}; const word = hira((w.word || '').replace(/[\s、,。]/g, ''));
  const nameOnly = hira((cfg.name || '').replace(/\s/g, ''));
  // 聞き取りの確定は遅れることがあるので、言葉が0.9秒変わらなくなったら答える
  let timer = null, busy = false;
  recog.onresult = (e) => {
    if (speaking || busy) return;
    let raw = ''; for (let i = e.resultIndex; i < e.results.length; i++) raw += e.results[i][0].transcript;
    raw = raw.replace(/\s/g, ''); if (!raw) return;
    $('heard').textContent = `「${raw}」`;
    clearTimeout(timer);
    // 呼びかけで言葉が止まったときは、続けて用件を言うかもしれないので少し長く待つ
    const h = hira(raw); const endsWake = !active && ((word && h.endsWith(word)) || (nameOnly && h.endsWith(nameOnly)));
    timer = setTimeout(async () => { busy = true; try { recog.abort(); } catch {} try { await handle(raw); } finally { busy = false; } }, endsWake ? 1800 : 900);
  };
  async function handle(raw) {
    const txt = hira(raw);
    if (!active) {
      if (w.mode !== 'button' && (txt.includes(word) || (nameOnly && txt.includes(nameOnly)))) {
        // ひらがなにそろえた文で呼びかけの位置を探し、その後ろを元の文から取る（1文字ずつ対応しているので位置は同じ）
        const hit = txt.includes(word) ? word : nameOnly;
        const rest = raw.slice(txt.lastIndexOf(hit) + hit.length).replace(/^[、,。]/, '');
        if (rest.length > 1) { await respond(rest); } else { wake(); await say(st().greet); }
      }
      return;
    }
    await respond(raw);
  };
  recog.onend = () => { if (wantRun && !speaking) { try { recog.start(); } catch {} } };
  recog.onerror = (e) => { if (e.error === 'not-allowed') $('status').textContent = 'マイクが許可されていません（アドレスバーのマイクの印から許可してください）'; };
  $('startBtn').onclick = async () => { startListening(); wake(); await say(st().greet); };
  if (w.mode !== 'button') startListening();
  $('status').textContent = w.mode === 'button' ? '起動ボタンを押してください' : `「${w.word}」を待っています`;
}
function startListening() { if (!wantRun) { wantRun = true; try { recog.start(); } catch {} } }
function wake() { active = true; document.body.classList.add('listening'); $('status').textContent = '聞いています…'; }
function sleep() { active = false; document.body.classList.remove('listening'); const w = cfg.wake || {}; $('status').textContent = w.mode === 'button' ? '起動ボタンを押してください' : `「${w.word}」を待っています`; }
async function respond(txt) { wake(); await say(answer(txt)); sleep(); }

load();
