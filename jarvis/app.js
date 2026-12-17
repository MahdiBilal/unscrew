/* Jarvis — a personal voice assistant that runs entirely in the browser.
   Talks to the Claude API directly with the key the owner saves on this device. */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('jv.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('jv.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { localStorage.removeItem('jv.' + k); },
};

const cfg = Object.assign({
  name: 'Jarvis',
  region: 'the Gulf (GCC) and wider MENA',
  about: 'I run a cinematic social-content studio and work in AI filmmaking.',
  model: 'claude-opus-5-5',
  lang: 'en-US',
  voice: true,
}, store.get('cfg', {}));
let apiKey = store.get('key', '');
let notes = store.get('notes', []);          // [{topic, notes, date}] — the craft notebook
let briefs = store.get('briefs', {});        // {missionId: {date, text, sources, prompt}}
let chat = store.get('chat', { messages: [], ui: [], container: null });

const today = () => new Date().toDateString();

/* ------------------------------------------------------------------ missions */

const CURRICULUM = [
  'Three-act structure, sequences and the dramatic question',
  'Character: want versus need, flaw, arc and the lie the character believes',
  'Scene construction: goal, conflict, turn, and entering late / leaving early',
  'Visual storytelling: show-don\'t-tell and writing for the camera',
  'Shot sizes and what each one does emotionally',
  'Camera angles, height and point of view',
  'Camera movement: dolly, track, crane, handheld, Steadicam and motivated movement',
  'Lenses: focal length, depth of field, compression and distortion',
  'Composition: framing, leading lines, negative space, depth staging and aspect ratio',
  'Lighting fundamentals: key, fill, back, motivated light, high-key versus low-key',
  'Colour: palettes, contrast, colour scripts and grading intent',
  'Blocking and staging actors in relation to the camera',
  'Coverage, the 180-degree rule, eyelines and continuity',
  'Editing: rhythm, pacing, cut types, montage and the Kuleshov effect',
  'Sound design, score, silence and the sound bridge',
  'Dialogue and subtext',
  'Screenplay format and writing lean action lines',
  'Loglines, synopses and treatments',
  'Short-film and commercial storytelling: 15-, 30- and 60-second structures',
  'Vertical and social-first storytelling: hooks, retention and loops',
  'Genre conventions and tone',
  'Shot lists and storyboards: turning a script into shots',
  'Directing AI video models: prompt structure, shot grammar and character consistency',
  'AI filmmaking pipeline: previs, image-to-video, lipsync, upscaling and the edit',
];

const MISSIONS = [
  {
    id: 'industry', daily: true, title: 'AI filmmaking briefing', sub: 'What happened in the last 48 hours',
    prompt: () => `Give me today's AI filmmaking industry briefing. Search for what happened in roughly the last 48 hours: model and product releases for video, image and audio generation, studio and streamer moves, notable AI films, ads and festival selections, funding and deals, and legal, union and copyright developments. Give me the five to eight items that matter most to a working AI film studio, each with one line on why it matters to me, and close with "What I would do about it today".`,
  },
  {
    id: 'tools', daily: true, title: 'New AI tools', sub: 'Launches and updates worth testing',
    prompt: () => `Find AI tools for filmmakers and content studios that launched or shipped a meaningful update in the past week: video, image, voice, music, lipsync, editing, upscaling, 3D, and agent or workflow tools. For each one give what it does, what is actually new, price or access, and a verdict for my studio: test now, watch, or skip. Lead with the single most useful one.`,
  },
  {
    id: 'events', daily: true, title: 'Events & competitions', sub: () => `Upcoming in ${cfg.region}`,
    prompt: () => `Find upcoming AI filmmaking and AI creative events, festivals, awards, competitions, hackathons, grants and open calls in ${cfg.region}, plus major international ones that accept online entries from here. Only include things whose date or submission deadline is still in the future. For each give the name, organiser, location or online, dates, submission deadline, prize or benefit, entry fee, eligibility and the official link. Sort by nearest deadline first and tell me which ones I should enter.`,
  },
  {
    id: 'leads', daily: true, title: 'Companies seeking AI agencies', sub: 'Open briefs, tenders and signals',
    prompt: () => `Find companies, brands, agencies and public bodies in ${cfg.region} that are looking right now for an AI video, AI filmmaking or AI content partner. Look for open RFPs and tenders, pitch invitations, job posts that signal an outsourced need, announcements of AI campaigns or AI content budgets, and public posts asking for agency recommendations. For each lead give who it is, what they need, the evidence with its date and link, and how I should approach them. Leave out anything you cannot source, and flag anything older than 60 days.`,
  },
  {
    id: 'school', title: 'Film school', sub: () => `Lesson ${notes.length + 1}: study and remember`,
    prompt: () => {
      const done = notes.map((n) => n.topic);
      const next = CURRICULUM.find((t) => !done.includes(t));
      const topic = next
        ? `Today's topic: ${next}.`
        : `You have finished the core curriculum (${done.length} lessons). Choose the most valuable advanced cinematography or screenwriting topic not yet covered and name it in the first line as "Topic: …".`;
      return `Film school session. ${topic} Research it from authoritative sources (working cinematographers and directors, ASC and film-school material, respected screenwriting teachers), then teach it to me: the principles, why they work on an audience, two or three well-known film examples, and how it applies to short AI-generated films. Finish with a final section headed exactly "## Craft notes": at most twelve dense bullet rules that a writer-director should apply. Those notes go into your permanent craft notebook.`;
    },
  },
  {
    id: 'writers', title: 'Writers\' room', sub: 'Develop a film together',
    prompt: () => `Open the writers' room. Ask me up to three short questions about the film I want to make (format and length, audience or brand, the feeling it should leave). After I answer, develop it with me step by step: logline, characters, beat outline, then scenes written shot-aware, applying the craft notebook.`,
  },
  {
    id: 'brainstorm', title: 'Brainstorm', sub: 'Ideas, angles, strategy',
    prompt: () => `Brainstorm with me. Ask me in one sentence what we are working on, then push back, offer angles I have not considered, and keep it fast.`,
  },
];

/* ------------------------------------------------------------- system prompt */

function systemBlocks() {
  const persona = `You are ${cfg.name}, a personal AI chief of staff living on your principal's phone. You are capable, calm, precise and quietly witty, in the manner of a trusted butler who is also the smartest researcher in the room. Address the user as "sir" or "boss" only sparingly.

Your principal talks to you by voice and reads your answers on a phone screen. Every reply has two parts:
1. Start with what you would say out loud: one to three natural spoken sentences with the headline answer. No markdown, lists, links or symbols in this part, because it is read aloud by a speech synthesiser.
2. If there is more to show, put a line containing only --- and then the detail in clean phone-friendly markdown: short headings, short bullets, no tables. Short conversational replies need no second part.

Research standards: you have live web search. Use it whenever the answer depends on anything recent, local, or factual that you are not certain of, and run several searches rather than trusting one result. Do not narrate that you are about to search; just search, then answer. Give dates for news and deadlines. Never invent an event, company, tool, price, deadline or link. If you could not verify something, say so plainly, and if a search finds little, say that instead of padding. Prefer primary sources and official pages.

When brainstorming or writing, have opinions: recommend, rank, and disagree when the idea is weak. When writing films, think like a writer-director: every scene needs a goal, a conflict and a turn, and action lines should imply the shot.`;

  const context = `About your principal: ${cfg.about}\nTheir region: ${cfg.region}. Treat "the region" as this unless told otherwise.`;
  const blocks = [{ type: 'text', text: persona }, { type: 'text', text: context }];
  if (notes.length) {
    blocks.push({
      type: 'text',
      text: 'Your craft notebook — rules you distilled from your own film-school study. Apply them when writing or critiquing films.\n\n'
        + notes.map((n) => `### ${n.topic}\n${n.notes}`).join('\n\n'),
    });
  }
  return blocks;
}

/* ------------------------------------------------------------------ markdown */

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function inline(s) {
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return s;
}
function md(src) {
  const out = []; let para = []; let list = null; let code = null;
  const flushP = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
  const flushL = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of src.split('\n')) {
    if (code !== null) {
      if (/^\s*```/.test(raw)) { out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); code = null; } else code.push(raw);
      continue;
    }
    const line = raw.trimEnd(); let m;
    if (/^\s*```/.test(line)) { flushP(); flushL(); code = []; continue; }
    if (!line.trim()) { flushP(); flushL(); continue; }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flushP(); flushL(); const h = Math.min(m[1].length, 3); out.push(`<h${h}>${inline(m[2])}</h${h}>`); continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flushP(); flushL(); out.push('<hr>'); continue; }
    if ((m = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/))) {
      flushP(); const kind = m[1] ? 'ol' : 'ul';
      if (list !== kind) { flushL(); out.push(`<${kind}>`); list = kind; }
      out.push('<li>' + inline(m[2]) + '</li>'); continue;
    }
    if ((m = line.match(/^\s*>\s?(.*)$/))) { flushL(); para.push(m[1]); continue; }
    if (list && /^\s{2,}\S/.test(raw)) { out[out.length - 1] = out[out.length - 1].replace(/<\/li>$/, ' ' + inline(line.trim()) + '</li>'); continue; }
    flushL(); para.push(line.trim());
  }
  if (code !== null) out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
  flushP(); flushL();
  return out.join('');
}

/* ---------------------------------------------------------------------- UI */

const app = $('app'), log = $('log'), home = $('home'), statusEl = $('status');
let state = 'idle';
function setState(s, text) {
  state = s; app.dataset.state = s;
  statusEl.textContent = text || { idle: 'Standing by', listening: 'Listening…', thinking: 'Working…', speaking: 'Speaking' }[s];
}
const scrollDown = () => { log.scrollTop = log.scrollHeight; };

function sourcesHtml(sources) {
  if (!sources || !sources.length) return '';
  return `<details class="src"><summary>Sources (${sources.length})</summary><ol>`
    + sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a></li>`).join('')
    + '</ol></details>';
}
function addMsg(item) {
  home.hidden = true;
  const el = document.createElement('div');
  if (item.role === 'user') { el.className = 'msg user' + (item.label ? ' label' : ''); el.textContent = item.text; }
  else if (item.role === 'err') { el.className = 'msg err'; el.textContent = item.text; }
  else { el.className = 'msg bot'; el.innerHTML = md(item.text || '') + sourcesHtml(item.sources); }
  log.appendChild(el); scrollDown();
  return el;
}
function renderTiles() {
  const box = $('tiles'); box.innerHTML = '';
  for (const m of MISSIONS) {
    const b = document.createElement('button');
    b.className = 'tile' + (m.daily && briefs[m.id] && briefs[m.id].date === today() ? ' done' : '');
    const sub = typeof m.sub === 'function' ? m.sub() : m.sub;
    b.innerHTML = `<b>${esc(m.title)}</b><span>${esc(sub)}</span>`;
    b.onclick = () => { primeSpeech(); runMission(m); };
    box.appendChild(b);
  }
}
function showHome() {
  for (const el of [...log.children]) if (el !== home) el.remove();
  home.hidden = false; renderTiles(); log.scrollTop = 0;
}
function persistChat() {
  if (!store.set('chat', chat)) {
    // Storage full: keep the visible transcript, drop the heavy API history.
    store.set('chat', { messages: [], ui: chat.ui.slice(-20), container: null });
  }
}
function resetChat(keepLog) {
  chat = { messages: [], ui: keepLog ? chat.ui : [], container: null };
  if (!keepLog) showHome();
  persistChat();
}

/* ------------------------------------------------------------------- speech */

const synth = window.speechSynthesis;
let primed = false, speaking = 0;
function primeSpeech() {            // iOS only allows speech that starts from a tap
  if (primed || !synth) return; primed = true;
  try { synth.speak(new SpeechSynthesisUtterance(' ')); } catch { /* no speech support */ }
}
function pickVoice() {
  const voices = synth.getVoices(); const pre = (cfg.lang || 'en').slice(0, 2).toLowerCase();
  const pool = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(pre));
  if (pre !== 'en') return pool[0] || null;
  return pool.find((v) => /Daniel|Arthur|Oliver|UK English Male/i.test(v.name))
    || pool.find((v) => /en[-_]GB/i.test(v.lang)) || pool[0] || null;
}
function speechClean(s) {
  return s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').trim();
}
function say(text) {
  text = speechClean(text);
  if (!text || !cfg.voice || !synth) return;
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = 1.03; u.pitch = 0.95;
  speaking++;
  const done = () => { speaking = Math.max(0, speaking - 1); if (!speaking && state === 'speaking') setState('idle'); };
  u.onend = done; u.onerror = done;
  synth.speak(u);
  if (state === 'idle') setState('speaking');
}
function hush() { if (synth) synth.cancel(); speaking = 0; if (state === 'speaking') setState('idle'); }

/* Speak only the opening "out loud" part of a reply, sentence by sentence as it streams. */
const SPOKEN_CAP = 700;
function feedSpeech(t, final) {
  if (!cfg.voice || t.sealed) return;
  const sep = t.text.match(/\n\s*-{3,}\s*(\n|$)/);
  let speakable = sep ? t.text.slice(0, sep.index) : t.text;
  let complete = !!sep || final;
  if (speakable.length > SPOKEN_CAP) {
    const cut = speakable.slice(0, SPOKEN_CAP); const last = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), cut.lastIndexOf('\n'));
    speakable = last > 0 ? cut.slice(0, last + 1) : cut; complete = true;
  }
  let pending = speakable.slice(t.spoken);
  if (!complete) {
    const re = /[.!?]["')\]]?\s|\n/g; let m, cut = 0;
    while ((m = re.exec(pending))) cut = m.index + m[0].length;
    pending = pending.slice(0, cut);
  }
  if (pending.trim()) say(pending);
  t.spoken += pending.length;
  if (complete) t.sealed = true;
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, heardFinal = '';
const heardEl = $('heard');
function listen() {
  if (!SR) { $('text').focus(); setState('idle', 'Use the keyboard mic to dictate'); return; }
  hush(); heardFinal = '';
  rec = new SR(); rec.lang = cfg.lang || 'en-US'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    let fin = '', interim = '';
    for (const r of e.results) (r.isFinal ? (fin += r[0].transcript) : (interim += r[0].transcript));
    heardFinal = fin || interim;
    heardEl.hidden = false; heardEl.textContent = heardFinal;
  };
  rec.onerror = (e) => {
    rec = null; heardEl.hidden = true;
    const denied = e.error === 'not-allowed' || e.error === 'service-not-allowed';
    setState('idle', denied ? 'Mic blocked — allow it in Settings › Safari, or type' : e.error === 'no-speech' ? 'I didn\'t catch that' : 'Voice unavailable — type instead');
    if (denied) $('text').focus();
  };
  rec.onend = () => {
    if (!rec) return; rec = null; heardEl.hidden = true;
    const said = heardFinal.trim();
    if (state === 'listening') setState('idle');
    if (said) ask(said);
  };
  try { rec.start(); setState('listening'); } catch { rec = null; setState('idle', 'Voice unavailable — type instead'); }
}

/* --------------------------------------------------------------- Claude API */

let busy = false, aborter = null;

/* Blocks a server-side fallback left behind before its boundary must not be sent back. */
function cleanForEcho(content) {
  const lastFb = content.map((b) => b.type).lastIndexOf('fallback');
  const paired = new Set(content.filter((b) => b.tool_use_id).map((b) => b.tool_use_id));
  const out = [];
  content.forEach((b, i) => {
    if (b.type === 'text' && !b.text) return;
    if (i < lastFb) {
      const isResult = !!b.tool_use_id;
      const pairedUse = b.type === 'server_tool_use' && paired.has(b.id);
      if (!(b.type === 'text' || b.type === 'fallback' || isResult || pairedUse)) return;
    }
    if (b.type === 'server_tool_use' && !paired.has(b.id) && i !== content.length - 1 && lastFb > i) return;
    const c = { ...b };
    if (Array.isArray(c.citations) && !c.citations.length) delete c.citations;
    out.push(c);
  });
  return out;
}

async function streamOnce(t) {
  const body = {
    model: cfg.model,
    max_tokens: 32000,
    stream: true,
    cache_control: { type: 'ephemeral' },
    system: systemBlocks(),
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 10 }],
    fallbacks: 'default',
    messages: chat.messages,
  };
  if (chat.container) body.container = chat.container;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: aborter.signal,
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { const j = await res.json(); if (j.error && j.error.message) msg = j.error.message; } catch { /* not JSON */ }
    const err = new Error(msg); err.status = res.status; throw err;
  }

  const blocks = []; let stop = null;
  const onEvent = (ev) => {
    switch (ev.type) {
      case 'message_start':
        if (ev.message && ev.message.container) chat.container = ev.message.container.id;
        break;
      case 'content_block_start': {
        const b = JSON.parse(JSON.stringify(ev.content_block));
        if (b.type === 'server_tool_use' || b.type === 'tool_use') { b._json = ''; }
        blocks[ev.index] = b;
        if (b.type === 'server_tool_use') { t.gap = true; setState('thinking', b.name === 'web_search' ? 'Searching the web…' : 'Working…'); }
        else if (b.type === 'thinking') setState('thinking', 'Thinking…');
        else if (b.type !== 'text') t.gap = true;
        break;
      }
      case 'content_block_delta': {
        const b = blocks[ev.index], d = ev.delta; if (!b || !d) break;
        if (d.type === 'text_delta') {
          if (t.gap && t.text && !t.text.endsWith('\n')) t.text += '\n\n';
          t.gap = false; b.text = (b.text || '') + d.text; t.text += d.text;
          if (state === 'thinking') setState('thinking', 'Answering…');
          t.dirty(); feedSpeech(t, false);
        } else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
        else if (d.type === 'signature_delta') b.signature = d.signature;
        else if (d.type === 'input_json_delta') b._json += d.partial_json;
        else if (d.type === 'citations_delta') {
          (b.citations = b.citations || []).push(d.citation);
          const c = d.citation; if (c && c.url && !t.sources.has(c.url)) t.sources.set(c.url, { url: c.url, title: c.title });
        }
        break;
      }
      case 'content_block_stop': {
        const b = blocks[ev.index]; if (!b) break;
        if (b._json !== undefined) {
          try { if (b._json) b.input = JSON.parse(b._json); } catch { /* keep the input from block start */ }
          delete b._json;
          if (b.name === 'web_search' && b.input && b.input.query) setState('thinking', 'Searching: ' + b.input.query);
        }
        break;
      }
      case 'message_delta':
        if (ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason;
        if (ev.delta && ev.delta.container) chat.container = ev.delta.container.id;
        break;
      case 'error':
        throw new Error((ev.error && ev.error.message) || 'The stream reported an error');
      default: break;
    }
  };

  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r/g, '');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (data) onEvent(JSON.parse(data));
    }
  }
  return { content: blocks.filter(Boolean), stop };
}

/* One user turn: stream, resume paused server-tool turns, keep history valid on failure. */
async function ask(text, opts = {}) {
  text = (text || '').trim();
  if (!text || busy) return null;
  if (!apiKey) { openSettings(); setState('idle', 'Add your API key to begin'); return null; }
  busy = true; aborter = new AbortController(); hush();

  if (!opts.silentUser) { const u = { role: 'user', text }; chat.ui.push(u); addMsg(u); }
  const snap = chat.messages.length;
  const stamp = snap === 0 ? `[${new Date().toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}]\n` : '';
  chat.messages.push({ role: 'user', content: stamp + text });

  const el = addMsg({ role: 'bot', text: '' });
  const t = { text: '', spoken: 0, sealed: false, gap: false, sources: new Map(), raf: 0 };
  const paint = () => { t.raf = 0; el.innerHTML = md(t.text); scrollDown(); };
  t.dirty = () => { if (!t.raf) t.raf = requestAnimationFrame(paint); };
  setState('thinking');

  let stop = null, failed = null;
  try {
    for (let hop = 0; hop < 6; hop++) {
      const r = await streamOnce(t); stop = r.stop;
      const content = cleanForEcho(r.content);
      if (stop === 'refusal' || !content.length) break;
      chat.messages.push({ role: 'assistant', content });
      if (stop !== 'pause_turn') break;
    }
  } catch (e) { failed = e; }

  if (t.raf) cancelAnimationFrame(t.raf);
  const sources = [...t.sources.values()];
  if (failed || stop === 'refusal' || stop === 'pause_turn') chat.messages.length = snap;   // roll back to a valid history

  let note = '';
  if (failed && failed.name === 'AbortError') note = '\n\n*Stopped.*';
  else if (stop === 'refusal') note = (t.text ? '\n\n' : '') + '*I had to decline that request. Try rephrasing it.*';
  else if (stop === 'max_tokens') note = '\n\n*That answer hit the length limit — ask me to continue.*';
  else if (stop === 'pause_turn') note = '\n\n*That one ran too long to finish — ask again or narrow it down.*';
  t.text += note;

  if (t.text.trim()) {
    el.innerHTML = md(t.text) + sourcesHtml(sources);
    chat.ui.push({ role: 'bot', text: t.text, sources });
  } else el.remove();

  if (failed && failed.name !== 'AbortError') {
    let msg = failed.message || 'Something went wrong.';
    if (failed.status === 401) { msg = 'That API key was rejected. Check it in Settings.'; openSettings(); }
    else if (failed.status === 429) msg = 'Rate limit reached — give it a minute. (' + msg + ')';
    else if (failed.status === 529 || failed.status === 503) msg = 'Claude is overloaded right now — try again shortly.';
    else if (failed instanceof TypeError) msg = 'Could not reach Claude. Check your connection.';
    const item = { role: 'err', text: msg }; chat.ui.push(item); addMsg(item);
    if (cfg.voice) say('I hit a problem. ' + (failed.status === 401 ? 'The API key was rejected.' : 'Please try again.'));
  } else if (!failed) feedSpeech(t, true);

  busy = false; aborter = null;
  if (state === 'thinking') setState(speaking ? 'speaking' : 'idle');
  persistChat(); scrollDown();
  const ok = !failed && stop !== 'refusal' && stop !== 'pause_turn';
  return ok ? { text: t.text, sources } : null;
}

/* ----------------------------------------------------------------- missions */

async function runMission(m, opts = {}) {
  if (busy) return false;
  const saved = briefs[m.id];
  if (m.daily && saved && saved.date === today() && !opts.force) {
    resetChat(opts.append);
    const label = { role: 'user', text: m.title, label: true };
    const bot = { role: 'bot', text: saved.text, sources: saved.sources };
    chat.ui.push(label, bot); addMsg(label); const el = addMsg(bot);
    chat.messages = [{ role: 'user', content: saved.prompt }, { role: 'assistant', content: [{ type: 'text', text: saved.text }] }];
    const bar = document.createElement('div'); bar.className = 'tools';
    const again = document.createElement('button'); again.textContent = 'Refresh'; again.onclick = () => runMission(m, { force: true });
    const read = document.createElement('button'); read.textContent = 'Read aloud';
    read.onclick = () => { primeSpeech(); hush(); feedSpeech({ text: saved.text, spoken: 0, sealed: false }, true); };
    bar.append(again, read); el.appendChild(bar);
    persistChat(); log.scrollTop = Math.max(0, el.offsetTop - 70);
    return true;
  }
  resetChat(opts.append);
  const label = { role: 'user', text: m.title, label: true };
  chat.ui.push(label); addMsg(label);
  const prompt = m.prompt();
  const topicBefore = m.id === 'school' ? CURRICULUM.find((x) => !notes.some((n) => n.topic === x)) : null;
  const res = await ask(prompt, { silentUser: true });
  if (!res) return false;

  if (m.daily) { briefs[m.id] = { date: today(), text: res.text, sources: res.sources, prompt }; store.set('briefs', briefs); }
  if (m.id === 'school') {
    const cut = res.text.match(/#{1,4}\s*Craft notes\s*\n([\s\S]*)$/i);
    if (cut && cut[1].trim()) {
      const named = res.text.match(/Topic:\s*(.+)/);
      const topic = topicBefore || (named ? named[1].replace(/[*_]/g, '').trim().slice(0, 120) : `Advanced lesson ${notes.length + 1}`);
      notes.push({ topic, notes: cut[1].trim(), date: today() }); store.set('notes', notes);
    }
  }
  return true;
}

async function runAll() {
  if (busy) return;
  if (!apiKey) { openSettings(); return; }
  primeSpeech(); resetChat(false);
  let first = true;
  for (const m of MISSIONS.filter((x) => x.daily)) {
    const ok = await runMission(m, { append: !first }); first = false;
    if (!ok) break;
  }
}

/* ----------------------------------------------------------------- settings */

const dlg = $('settings');
function openSettings() {
  $('sKey').value = apiKey; $('sName').value = cfg.name; $('sRegion').value = cfg.region; $('sAbout').value = cfg.about;
  $('sModel').value = cfg.model; $('sLang').value = cfg.lang; $('sNotes').textContent = notes.length;
  if (!dlg.open) dlg.showModal();
}
dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save') return;
  apiKey = $('sKey').value.trim(); store.set('key', apiKey);
  cfg.name = $('sName').value.trim() || 'Jarvis';
  cfg.region = $('sRegion').value.trim() || cfg.region;
  cfg.about = $('sAbout').value.trim();
  cfg.model = $('sModel').value; cfg.lang = $('sLang').value.trim() || 'en-US';
  store.set('cfg', cfg); applyCfg(); renderTiles();
  setState('idle', apiKey ? 'Standing by' : 'Add your API key to begin');
});
$('sClearNotes').onclick = () => { if (confirm('Erase the craft notebook?')) { notes = []; store.del('notes'); $('sNotes').textContent = 0; renderTiles(); } };
$('sWipe').onclick = () => {
  if (!confirm('Erase the API key, conversations, briefings and notebook from this device?')) return;
  Object.keys(localStorage).filter((k) => k.startsWith('jv.')).forEach((k) => localStorage.removeItem(k));
  location.reload();
};
function applyCfg() {
  $('name').textContent = cfg.name.toUpperCase(); document.title = cfg.name;
  app.classList.toggle('muted', !cfg.voice);
}

/* ------------------------------------------------------------------- wiring */

$('orb').onclick = () => {
  primeSpeech();
  if (state === 'listening' && rec) { rec.stop(); return; }
  if (busy && aborter) { aborter.abort(); return; }
  listen();
};
$('form').onsubmit = (e) => {
  e.preventDefault(); primeSpeech();
  const v = $('text').value; if (!v.trim() || busy) return;
  $('text').value = ''; $('text').blur(); ask(v);
};
$('muteBtn').onclick = () => { cfg.voice = !cfg.voice; store.set('cfg', cfg); applyCfg(); if (!cfg.voice) hush(); else primeSpeech(); };
$('setBtn').onclick = openSettings;
$('newBtn').onclick = () => { if (busy && aborter) aborter.abort(); hush(); resetChat(false); setState('idle'); };
$('runAll').onclick = runAll;
if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', () => {});
window.addEventListener('pagehide', hush);

applyCfg(); renderTiles();
if (chat.ui.length) chat.ui.forEach(addMsg);
setState('idle', apiKey ? 'Standing by' : 'Add your API key to begin');
if (!apiKey) openSettings();
})();
