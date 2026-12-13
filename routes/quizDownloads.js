



// routes/quizDownloads.js
// Authenticated, on-demand question paper and memorandum PDFs.
// This file never modifies quizzes, results, accounts or payment records.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createQuizVisualRenderer } from './quizPdfVisuals.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_ALL_IMAGE_BYTES = 24 * 1024 * 1024;
const MAX_IMAGE_COUNT = 40;
const MAX_BLOCKS = 150;
const MAX_SOURCE_CHARS = 350000;
const MAX_HTML_BYTES = 24 * 1024 * 1024;
const PDF_CONCURRENCY = 1; // One Chromium PDF job at a time on a small Node service.
let activeJobs = 0;
let mathEnginePromise;

export const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const clean = value => String(value ?? '').replace(/\r\n?/g, '\n').trim();
const fail = (status, message) => Object.assign(new Error(message), { status });

// Only real dated paid entitlements count; a trial is not a premium payment.
function hasDatedPaidAccess(user, now) {
  return (user.subscriptionStatus === 'active' && Date.parse(user.paidUntil) > now) ||
    (user.premium === true && Date.parse(user.premiumExpiresAt) > now);
}

// Strict download policy. Practice memos may be used for revision before attempting;
// a scheduled marks-release date must nevertheless be respected.
export function checkDownloadAccess(quiz, user, kind, now = Date.now()) {
  if (!user) throw fail(401, 'Please sign in again.');
  if (!quiz) throw fail(404, 'Quiz not found.');
  if (String(quiz.contentType || 'quiz').toLowerCase() !== 'quiz') {
    throw fail(403, 'Downloads are available for practice quizzes only.');
  }
  if (!['questions', 'memo'].includes(kind)) throw fail(404, 'Unknown download type.');
  if (['admin', 'editor', 'tester'].includes(user.role)) return;
  if (user.role !== 'learner' || !['learner', 'practice'].includes(user.accountType)) {
    throw fail(403, 'You do not have access to this download.');
  }
  if (!Number.isInteger(Number(user.grade)) || Number(user.grade) < 8 || Number(user.grade) > 12 ||
      Number(quiz.grade) !== Number(user.grade)) {
    throw fail(403, 'This quiz is not available for your grade.');
  }
  if (quiz.isPublished !== true || quiz.isFrozen === true ||
      (quiz.publishAt && Date.parse(quiz.publishAt) > now) ||
      (quiz.availableFrom && Date.parse(quiz.availableFrom) > now) ||
      (quiz.availableUntil && Date.parse(quiz.availableUntil) < now)) {
    throw fail(403, 'This quiz is not currently available.');
  }
  const premium = quiz.accessLevel === 'premium' || quiz.isPremium === true ||
    quiz.requiresPayment === true || Number(quiz.accessFee) > 0;
  if (premium && !hasDatedPaidAccess(user, now)) {
    throw fail(403, 'This quiz requires active paid access.');
  }
  if (kind === 'memo' && quiz.marksReleaseAt && Date.parse(quiz.marksReleaseAt) > now) {
    throw fail(403, 'The memorandum has not been released yet.');
  }
}

// Use local MathJax modules, not a CDN, so mathematical notation is rendered
// before printing even if the browser has no Internet access.
async function getMathEngine() {
  if (!mathEnginePromise) {
    mathEnginePromise = (async () => {
      const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }] = await Promise.all([
        import('mathjax-full/js/mathjax.js'), import('mathjax-full/js/input/tex.js'),
        import('mathjax-full/js/output/svg.js'), import('mathjax-full/js/adaptors/liteAdaptor.js'),
        import('mathjax-full/js/handlers/html.js'), import('mathjax-full/js/input/tex/AllPackages.js')
      ]);
      const adaptor = liteAdaptor();
      RegisterHTMLHandler(adaptor);
      const tex = new TeX({
        packages: ['base', 'ams', 'amscd', 'bbox', 'boldsymbol', 'cancel', 'cases', 'color',
          'colortbl', 'mathtools', 'mhchem', 'newcommand', 'upgreek', 'unicode', 'verb', 'textmacros'],
        maxBuffer: 15000, maxMacros: 1000,
        formatError: (_jax, error) => { throw error; }
      });
      const svg = new SVG({ fontCache: 'none' });
      const document = mathjax.document('', { InputJax: tex, OutputJax: svg });
      return (source, display = false) => {
        if (source.length > 12000) throw fail(422, 'A mathematical expression is too long to print.');
        tex.reset();
        const node = document.convert(source, { display, em: 16, ex: 8, containerWidth: 650 });
        const result = adaptor.outerHTML(node);
        if (/data-mml-node="merror"/.test(result)) throw fail(422, 'A mathematical expression could not be rendered.');
        return result;
      };
    })().catch(error => { mathEnginePromise = undefined; throw error; });
  }
  return mathEnginePromise;
}

function decodeTextEntities(text) {
  return text.replace(/&(lt|gt|amp|quot|apos|nbsp|#39);/g, (_, key) =>
    ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", '#39': "'", nbsp: ' ' })[key]);
}

function plainMarkup(source) {
  // Recognise basic formatting from stored notes/solutions; escape everything else.
  return escapeHtml(decodeTextEntities(source))
    .replace(/&lt;br\s*\/?&gt;/gi, '\n')
    .replace(/\[br\]/gi, '\n')
    .replace(/&lt;(\/?)(strong|b|em|i|u|sup|sub)&gt;/gi, '<$1$2>')
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/(^|\n)(?:#{1,4}\s+)([^\n]+)/g, '$1<strong>$2</strong>')
    .replace(/(^|\n)(Given|Required|Reasoning|Reason|Approach|Formula|Substitution|Calculations?|Final Answer)\s*:?\s*(?=\n|$)/gi, '$1<strong><em>$2</em></strong>')
    .replace(/\n/g, '<br>');
}

const MATH_TOKENS = /\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$\$([\s\S]*?)\$\$|(?<!\$)\$([^$\n]+)\$(?!\$)/g;
const VISUAL_TYPES = 'FREQUENCY_TABLE|BOX_PLOT|BOX_WHISKER|FUNCTION_GRAPH|TRIG_GRAPH|HISTOGRAM|PIE_CHART|PIE|RULE_DIAGRAM|RULE|PATTERN|GEOMETRY|TABLE|GRAPH|VENN|TREE|CIRCLE';
const visualPattern = () => new RegExp('\\[\\[\\s*(' + VISUAL_TYPES + ')\\b([^\\]]*)\\]\\]([\\s\\S]*?)\\[\\[\\s*\\/\\s*\\1\\s*\\]\\]', 'gi');
const visualOpening = () => new RegExp('\\[\\[\\s*(?:' + VISUAL_TYPES + ')\\b', 'i');

function createRichRenderer(math) {
  const inline = (value) => {
    const source = clean(value);
    if (!source) return '';
    const out = [];
    let cursor = 0;
    for (const match of source.matchAll(MATH_TOKENS)) {
      out.push(plainMarkup(source.slice(cursor, match.index)));
      const body = match[1] ?? match[2] ?? match[3] ?? match[4];
      const display = match[1] !== undefined || match[3] !== undefined;
      out.push(math(decodeTextEntities(body), display));
      cursor = match.index + match[0].length;
    }
    const remaining = source.slice(cursor);
    // Older content sometimes stores a bare LaTeX expression on its own line.
    // Only treat an explicitly TeX-looking, non-prose line as maths.
    if (cursor === 0 && !source.includes('\n') && /^\\(?:displaystyle|frac|dfrac|tfrac|sqrt|begin|boxed|cancel)\b/.test(source)) {
      return math(decodeTextEntities(source), false);
    }
    out.push(plainMarkup(remaining));
    return out.join('');
  };
  const draw = createQuizVisualRenderer(inline);
  return (value, { fill = false } = {}) => {
    const text = clean(value).replace(/^\s*\[\[NOTE_ROLE:(?:instruction|main|information|subquestion)\]\]\s*/i, '');
    const renderPlain = s => inline(fill ? s.replace(/\[\[\s*[^\]]*?\s*\]\]/g, '\uE200') : s).replaceAll('\uE200', '<span class="fill-blank"></span>');
    const pieces = [];
    let cursor = 0;
    for (const match of text.matchAll(visualPattern())) {
      const preceding = text.slice(cursor, match.index);
      if (visualOpening().test(preceding)) throw fail(422, 'An assessment diagram is incomplete.');
      if (preceding.trim()) pieces.push(`<div class="rich-part">${renderPlain(preceding)}</div>`);
      pieces.push(draw(match[1].toUpperCase(), match[2], match[3]));
      cursor = match.index + match[0].length;
    }
    const tail = text.slice(cursor);
    if (visualOpening().test(tail)) throw fail(422, 'An assessment diagram is incomplete.');
    if (tail.trim()) pieces.push(`<div class="rich-part">${renderPlain(tail)}</div>`);
    return pieces.join('');
  };
}

// Image retrieval is deliberately restricted to public, approved image hosts.
// Redirects, arbitrary protocols, IP addresses, private hosts and huge files are rejected.
function validateImageUrl(value) {
  let input = clean(value);
  if (/^\/uploads\//.test(input)) input = 'https://api.practiceonline.co.za' + input;
  let url;
  try { url = new URL(input); } catch { throw fail(422, 'An assessment image has an invalid URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw fail(422, 'An assessment image uses an unsupported URL.');
  }
  const host = url.hostname.toLowerCase();
  const cloudName = String(process.env.PDF_CLOUDINARY_CLOUD_NAME || 'dopoxadlr').trim();
  const trustedCloudinary = host === 'res.cloudinary.com' && url.pathname.startsWith(`/${cloudName}/image/upload/`);
  const trustedUploads = host === 'api.practiceonline.co.za' && url.pathname.startsWith('/uploads/');
  const extraHosts = new Set(String(process.env.PDF_IMAGE_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
  // Additional hosts are an operator-controlled allowlist. Do not configure internal/private hosts.
  const extraAllowed = extraHosts.has(host) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host) && /[a-z]/i.test(host.split('.').at(-1)) &&
    !/(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(host);
  if (!trustedCloudinary && !trustedUploads && !extraAllowed) {
    throw fail(422, 'An assessment image is not hosted on an approved image service.');
  }
  return url.href;
}

function imageMime(bytes, contentType) {
  // Verify raster signatures rather than trusting a remote MIME header.
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (/^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) return 'image/gif';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (String(contentType).split(';')[0].trim().toLowerCase() === 'image/svg+xml') {
    const text = bytes.toString('utf8');
    if (/^\s*(?:<\?xml[^>]*\?>\s*)?<svg\b/i.test(text) && !/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text)) return 'image/svg+xml';
  }
  throw fail(422, 'An assessment image is not a supported PNG, JPEG, GIF, WebP or SVG file.');
}

async function getImage(value, signal) {
  const source = clean(value);
  let bytes, type;
  const data = source.match(/^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (data) {
    if (data[2].length > MAX_IMAGE_BYTES * 1.4) throw fail(422, 'An assessment image is too large.');
    bytes = Buffer.from(data[2], 'base64');
    type = imageMime(bytes, data[1]);
  } else {
    const url = validateImageUrl(source);
    let response;
    try {
      response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), redirect: 'error', headers: { Accept: 'image/*' } });
    } catch { throw fail(502, 'An assessment image could not be loaded.'); }
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => {});
      throw fail(502, 'An assessment image could not be loaded.');
    }
    if (Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) {
      await response.body.cancel().catch(() => {});
      throw fail(422, 'An assessment image is too large.');
    }
    const chunks = [];
    let total = 0;
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) throw fail(422, 'An assessment image is too large.');
        chunks.push(Buffer.from(value));
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    bytes = Buffer.concat(chunks);
    type = imageMime(bytes, response.headers.get('content-type'));
  }
  if (bytes.length > MAX_IMAGE_BYTES) throw fail(422, 'An assessment image is too large.');
  return { data: `data:${type};base64,${bytes.toString('base64')}`, size: bytes.length };
}

export async function loadQuizImages(quiz, signal) {
  const sources = [...new Set(quiz.questions.map(q => clean(q.imageUrl)).filter(Boolean))];
  if (sources.length > MAX_IMAGE_COUNT) throw fail(422, 'This assessment has too many images to download.');
  const images = new Map();
  let total = 0;
  let cursor = 0;
  const worker = async () => {
    while (cursor < sources.length) {
      const source = sources[cursor++];
      const image = await getImage(source, signal);
      total += image.size;
      if (total > MAX_ALL_IMAGE_BYTES) throw fail(422, 'This assessment contains too many large images.');
      images.set(source, image.data);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, sources.length) }, worker));
  return images;
}

function quizImageMarkup(q, images) {
  const source = clean(q.imageUrl);
  if (!source) return '';
  const data = images.get(source);
  if (!data) throw fail(422, 'An assessment image is missing.');
  return `<figure class="question-image"><img src="${escapeHtml(data)}" alt="${escapeHtml(q.imageAlt || 'Question diagram')}">${q.imageSource ? `<figcaption>${escapeHtml(q.imageSource)}</figcaption>` : ''}</figure>`;
}

function questionLabel(raw, index) {
  const match = raw.match(/^\s*(?:Question\s+)?(\d+(?:\.\d+)+\.?|\d+[.)])\s+/i);
  if (!match) return { label: String(index) + '.', text: raw };
  return { label: match[1], text: raw.slice(match[0].length) };
}

function correctAnswerValues(q) {
  const type = clean(q.type || 'mcq').toLowerCase();
  if (type === 'mcq') {
    const indexes = Array.isArray(q.correctIndexes) && q.correctIndexes.length ? q.correctIndexes : [q.correctIndex];
    return [...new Set(indexes)].filter(i => Number.isInteger(i) && i >= 0 && i < (q.options || []).length).map(i => String(q.options[i]));
  }
  if (type === 'fill') return (q.fillAnswers || []).map((value, i) => `${i + 1}. ${String(value)}`);
  if (type === 'text' && Array.isArray(q.answerFields) && q.answerFields.length) {
    return q.answerFields.map(f => [clean(f.prefix), clean(f.correctAnswer), clean(f.suffix)].filter(Boolean).join(' '));
  }
  if (type === 'text' || type === 'dropdown') return clean(q.correctText) ? [clean(q.correctText)] : [];
  return [];
}

function optionsMarkup(q, rich) {
  const type = clean(q.type || 'mcq').toLowerCase();
  if (type === 'mcq' || type === 'dropdown') {
    return `<div class="options">${(q.options || []).map((option, i) => `<div class="option"><span class="choice-label">${String.fromCharCode(65 + i)}.</span><div>${rich(option)}</div></div>`).join('')}</div>`;
  }
  if (type === 'text') {
    const fields = Array.isArray(q.answerFields) && q.answerFields.length ? q.answerFields : [{ prefix: q.answerPrefix, suffix: q.answerSuffix || q.unit }];
    return `<div class="typed-fields">${fields.map(f => `<div class="typed-field">${rich(f.prefix || '')}<span class="answer-line"></span>${rich(f.suffix || '')}</div>`).join('')}</div>`;
  }
  if (type === 'fill' && !/\[\[\s*[^\]]*?\s*\]\]/.test(String(q.text || ''))) {
    return `<div class="typed-fields">${(q.fillAnswers || ['']).map(() => '<div class="typed-field"><span class="answer-line"></span></div>').join('')}</div>`;
  }
  return '';
}

// Load Inter locally and embed it in the document (no external browser requests).
const pdfRequire = createRequire(import.meta.url);
let interCss;
function getInterCss() {
  if (interCss !== undefined) return interCss;
  try {
    const root = dirname(pdfRequire.resolve('@fontsource/inter/400.css'));
    interCss = [400, 600, 700].map(weight => {
      const bytes = readFileSync(join(root, 'files', `inter-latin-${weight}-normal.woff2`));
      return `@font-face{font-family:Inter;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');font-style:normal;font-weight:${weight};font-display:block;}`;
    }).join('\n');
  } catch (error) {
    // Installed system Inter can still be used during local development.
    console.warn('[quiz-pdf] Embedded Inter unavailable. Install @fontsource/inter:', error.message);
    interCss = '';
  }
  return interCss;
}

const PRINT_CSS = `
@media screen{body{max-width:210mm;margin:0 auto!important;padding:16mm 17mm 17mm!important}.preview-website{text-align:right;font-size:10px;color:#475569;margin-bottom:8px}}
@media screen and (max-width:600px){body{padding:16px!important}.watermark{font-size:clamp(28px,9vw,58pt)!important}}
@media print{.preview-website{display:none}}
@page{@bottom-left{content:"Practice Online";font-size:9px;color:#475569}@bottom-right{content:"Page " counter(page) " of " counter(pages);font-size:9px;color:#475569}}

*{box-sizing:border-box} html,body{margin:0;padding:0;background:#fff;color:#111827}
body{font-family:"Inter",sans-serif;font-size:13px;font-weight:400;color:#111827;line-height:1.5;letter-spacing:normal;word-spacing:normal;overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}
button,input,select,textarea{font-family:inherit}
h1{font-size:20px;font-weight:700}h2{font-size:16px;font-weight:600}h3{font-size:14px;font-weight:600}
@page{size:A4;margin:16mm 17mm 17mm;@top-right{content:"Visit https://practiceonline.co.za/";font-family:"Inter",sans-serif;font-size:10px;font-weight:400;color:#475569;vertical-align:middle;text-align:right}}
.watermark{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-36deg);z-index:999;white-space:nowrap;pointer-events:none;color:#3563a6;opacity:.085;font-family:"Inter",sans-serif;font-size:58pt;font-weight:400;letter-spacing:normal}
.brand{display:flex;justify-content:space-between;align-items:flex-end;padding:0 0 10pt;border-bottom:1.6pt solid #1b1648;margin:0 0 17pt}
.brand-name{font-size:20px;line-height:1.5;font-weight:600;color:#1b1648;letter-spacing:normal}.tagline{font-size:9pt;color:#475569;margin-top:3pt}
.brand-code{font-size:9pt;color:#475569;text-align:right;font-weight:600}
.paper-head{text-align:center;margin:0 0 16pt}.paper-type{font-size:10pt;letter-spacing:.11em;color:#3563a6;font-weight:700;text-transform:uppercase;margin-bottom:5pt}
h1{font-size:20px;line-height:1.5;color:#1b1648;margin:0 0 5pt}.subtitle{font-size:12pt;color:#334155;margin:0 0 12pt}.meta{display:flex;justify-content:space-between;flex-wrap:wrap;gap:6pt;background:#f3f6fa;border-top:1px solid #d5deeb;border-bottom:1px solid #d5deeb;padding:8pt 10pt;text-align:left;font-size:9.5pt}
.instructions{margin:0 0 15pt}.instructions h2{font-size:16px;color:#1b1648;margin:0 0 5pt}
.question{margin:0 0 14pt;break-inside:avoid-page}.question.memo{break-inside:auto}.question-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:10pt;margin:0 0 4pt;break-after:avoid-page}.q-no{font-weight:700;color:#1b1648;min-width:28pt}.marks{white-space:nowrap;color:#475569;font-size:9.5pt}.q-text{margin-bottom:5pt}.note{margin:0 0 12pt;break-inside:avoid-page}.note-main{font-weight:700;font-size:12pt;color:#1b1648;break-after:avoid-page}
.rich-part{margin:0 0 3pt}.rich-part:last-child{margin-bottom:0}.instruction{font-size:10pt;margin:0 0 4pt;color:#334155}.options{margin:6pt 0 0 22pt}.option{display:flex;gap:8pt;margin:0 0 4pt;break-inside:avoid-page}.choice-label{min-width:17pt}.typed-fields{margin:8pt 0 0 16pt}.typed-field{display:flex;gap:7pt;align-items:baseline;flex-wrap:wrap;min-height:23pt}.typed-field .rich-part{display:inline}.fill-blank{display:inline-block;width:45pt;height:12pt;border-bottom:.7pt solid #475569;vertical-align:baseline}.answer-line{display:inline-block;width:110pt;max-width:100%;height:13pt;border-bottom:.7pt solid #475569}
.question-image{margin:9pt auto;text-align:center;break-inside:avoid-page}.question-image img{display:block;max-width:100%;max-height:105mm;object-fit:contain;margin:0 auto;width:auto;height:auto}.question-image figcaption{font-size:8pt;color:#475569;text-align:center;margin-top:3pt}
.solution{border-top:1px solid #cbd5e1;padding-top:7pt;margin-top:8pt;break-inside:auto}.solution-label{font-size:10.5pt;font-weight:700;color:#1b1648;break-after:avoid-page;margin-bottom:5pt}.answer-value{margin:3pt 0 0;font-weight:600}.missing-answer{color:#64748b;font-style:italic}
mjx-container[jax="SVG"]{display:inline-block;max-width:100%;vertical-align:baseline;line-height:1.2}mjx-container[jax="SVG"][display="true"]{display:block;text-align:left;margin:5pt 0;break-inside:avoid-page}mjx-container>svg{max-width:100%;overflow:visible}
.noteVisualBlock,.assessmentVisualFrame{margin:8pt 0;break-inside:avoid-page}.noteVisualTitle{font-size:10.5pt;font-weight:600;text-align:center;margin:0 0 5pt}.generatedNoteGraphWrap{text-align:center;margin:auto;max-width:100%;}.generatedNoteGraphWrap>svg{display:block;max-width:100%;width:100%;height:auto;max-height:110mm;margin:auto;overflow:visible}.generatedNoteDiagram text{font-family:"Inter",sans-serif}.noteTableScroll{max-width:100%}.generatedNoteTable{border-collapse:collapse;min-width:0!important;width:100%;font-size:10pt;margin:0 auto;table-layout:auto}.generatedNoteTable th,.generatedNoteTable td{border:.8pt solid #64748b;padding:5pt 6pt;vertical-align:middle}.generatedNoteTable th{background:#edf1f6;font-weight:700}.generatedNoteTable thead{display:table-header-group}.generatedNoteTable tr{break-inside:avoid-page}.noteVisualError{display:none}
.end-paper{text-align:center;font-size:9pt;letter-spacing:.08em;font-weight:600;color:#475569;border-top:1px solid #cbd5e1;padding-top:8pt;margin:12pt 0 0;break-inside:avoid-page}
`;

export async function buildQuizPdfHtml(quiz, kind, images = new Map()) {
  if (!['questions', 'memo'].includes(kind)) throw fail(400, 'Unknown PDF type.');
  if (!Array.isArray(quiz.questions) || !quiz.questions.length) throw fail(422, 'This quiz does not contain any questions.');
  if (quiz.questions.length > MAX_BLOCKS) throw fail(422, 'This quiz is too large to download.');
  const memo = kind === 'memo';
  const sourceSize = JSON.stringify({ ...quiz, questions: quiz.questions.map(q => ({ ...q, imageUrl: '' })) }).length;
  if (sourceSize > MAX_SOURCE_CHARS) throw fail(422, 'This quiz is too large to download.');
  const math = await getMathEngine();
  const rich = createRichRenderer(math);
  let index = 0;
  let marks = 0;
  const sections = quiz.questions.map(q => {
    const type = clean(q.type || 'mcq').toLowerCase();
    const original = clean(q.text);
    const image = quizImageMarkup(q, images);
    if (type === 'note') {
      const role = original.match(/^\s*\[\[NOTE_ROLE:(instruction|main|information|subquestion)\]\]/i)?.[1]?.toLowerCase();
      return `<section class="note${role === 'main' ? ' note-main' : ''}">${rich(original)}${image}</section>`;
    }
    index += 1;
    const points = Math.max(0, Number(q.points) || 0);
    marks += points;
    const { label, text } = questionLabel(original, index);
    const question = rich(text, { fill: type === 'fill' });
    const instruction = clean(q.instruction) ? `<div class="instruction">${rich(q.instruction)}</div>` :
      type === 'mcq' && q.isMultiSelect ? '<div class="instruction">Select all correct answers.</div>' : '';
    let solution = '';
    if (memo) {
      const values = correctAnswerValues(q);
      const solutionText = clean(q.solution);
      solution = '<div class="solution">' +
        (solutionText ? `<div class="solution-label">Solution</div>${rich(solutionText)}` : '') +
        (values.length ? `<div class="solution-label">${solutionText ? 'Recorded answer' : 'Answer'}</div>${values.map(v => `<div class="answer-value">${rich(v)}</div>`).join('')}` :
          !solutionText ? '<div class="missing-answer">No memorandum answer has been recorded for this question.</div>' : '') + '</div>';
    }
    return `<section class="question${memo ? ' memo' : ''}"><div class="question-heading"><span class="q-no">${escapeHtml(label)}</span><span class="marks">[${points} ${points === 1 ? 'mark' : 'marks'}]</span></div><div class="q-text">${question}</div>${instruction}${image}${optionsMarkup(q, rich)}${solution}</section>`;
  });
  const paper = clean(quiz.paper).toLowerCase() === 'paper2' ? 'Paper 2' : 'Paper 1';
  const level = quiz.practiceCategory === 'exam_style' ? 'Exam-Style Practice' :
    quiz.practiceLevel === 'foundation' || (!quiz.practiceLevel && quiz.difficulty === 'easy') ? 'Foundation' : 'Advanced';
  const assessmentCode = clean(quiz.assessmentCode) || 'Practice Online Quiz';
  const subject = [quiz.grade ? `Grade ${quiz.grade}` : '', clean(quiz.subject), clean(quiz.curriculum)].filter(Boolean).join(' · ');
  const instructions = clean(quiz.assessmentInstructions || quiz.instructions);
  const title = clean(quiz.title || quiz.topic || 'Practice Quiz');
  const topic = clean(quiz.topic);
  const html = `<!doctype html><html lang="en-ZA"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">` +
    `<title>${escapeHtml(assessmentCode)} - ${memo ? 'Memo' : 'Questions'}</title><style>${getInterCss()}${PRINT_CSS}</style></head><body>` +
    `<div class="watermark" aria-hidden="true">Practice Online</div><div class="preview-website">Visit https://practiceonline.co.za/</div><header class="brand"><div><div class="brand-name">Practice Online</div><div class="tagline">Learn with understanding</div></div><div class="brand-code">${escapeHtml(assessmentCode)}</div></header>` +
    `<div class="paper-head"><div class="paper-type">${memo ? 'Memorandum' : 'Question paper'}</div><h1>${escapeHtml(title)}</h1><p class="subtitle">${escapeHtml(subject)}${topic && topic !== title ? ` · ${escapeHtml(topic)}` : ''}</p><div class="meta"><span>${escapeHtml(paper)} · ${escapeHtml(level)}</span><span>${index} ${index === 1 ? 'question' : 'questions'}</span><span>${marks} marks</span><span>${Number(quiz.timeLimitMinutes) || 0} minutes</span></div></div>` +
    (instructions ? `<section class="instructions"><h2>Instructions</h2>${rich(instructions)}</section>` : '') +
    sections.join('') + `<div class="end-paper">END OF ${memo ? 'MEMORANDUM' : 'QUESTION PAPER'}</div></body></html>`;
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) throw fail(422, 'This assessment is too large to print.');
  return html;
}

export async function renderPdf(html, filename, signal) {
  // The puppeteer package installs its matching Chrome build. For an existing
  // system Chromium, set PDF_CHROME_EXECUTABLE to its absolute path.
  const { default: puppeteer } = await import('puppeteer');
  let browser, page;
  const abortBrowser = () => { if (browser) void browser.close().catch(() => {}); };
  signal.addEventListener('abort', abortBrowser, { once: true });
  try {
    if (signal.aborted) throw fail(503, 'The download took too long. Please try again.');
    browser = await puppeteer.launch({
      headless: true,
      ...(process.env.PDF_CHROME_EXECUTABLE ? { executablePath: process.env.PDF_CHROME_EXECUTABLE } : {}),
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-background-networking'],
      timeout: 12000, protocolTimeout: 20000
    });
    if (signal.aborted) throw fail(503, 'The download took too long. Please try again.');
    page = await browser.newPage();
    // Stored markup is never executed as JavaScript. No remote browser requests.
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.isInterceptResolutionHandled()) return;
      if (request.url().startsWith('data:') || request.url() === 'about:blank') void request.continue().catch(() => {});
      else void request.abort().catch(() => {});
    });
    await page.setViewport({ width: 794, height: 1123 });
    await page.setContent(html, { waitUntil: 'load', timeout: 12000 });
    const badImages = await page.evaluate(() => Array.from(document.images).filter(img => !img.complete || !img.naturalWidth || !img.naturalHeight).length);
    if (badImages) throw fail(422, 'An assessment image could not be printed.');
    if (signal.aborted) throw fail(503, 'The download took too long. Please try again.');
    const pdf = await page.pdf({
      format: 'A4', preferCSSPageSize: true, printBackground: true,
      displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: `<div style="font:8px Inter,sans-serif;color:#64748b;width:100%;margin:0 17mm;display:flex;justify-content:space-between;border-top:1px solid #dbe1e9;padding-top:5px"><span>Practice Online | ${escapeHtml(filename)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: '16mm', right: '17mm', bottom: '17mm', left: '17mm' },
      timeout: 18000
    });
    return Buffer.from(pdf);
  } finally {
    signal.removeEventListener('abort', abortBrowser);
    if (page) await page.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

export function registerQuizDownloads(app, { authRequired, Quiz, User, rateLimit }) {
  const limiter = rateLimit({ windowMs: 60 * 1000, max: 8,
    keyGenerator: req => String(req.user.userId), standardHeaders: true, legacyHeaders: false,
    message: { message: 'Too many download requests. Please try again shortly.' } });
  app.get('/api/quizzes/:id/download/:kind', authRequired, limiter, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const kind = String(req.params.kind || '').toLowerCase();
    if (!['questions', 'memo'].includes(kind)) return res.status(404).json({ message: 'Unknown download type.' });
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(400).json({ message: 'Invalid quiz ID.' });
    let occupied = false;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 39000);
    const cancelOnClose = () => { if (!res.writableEnded) controller.abort(); };
    res.once('close', cancelOnClose);
    try {
      const [quiz, user] = await Promise.all([
        Quiz.findById(req.params.id).lean(),
        User.findById(req.user.userId).select('role grade accountType subscriptionStatus paidUntil premium premiumExpiresAt').lean()
      ]);
      checkDownloadAccess(quiz, user, kind);
      if (!Array.isArray(quiz.questions) || !quiz.questions.length || quiz.questions.length > MAX_BLOCKS) throw fail(422, 'This quiz cannot be printed.');
      if (activeJobs >= PDF_CONCURRENCY) throw fail(503, 'The PDF service is busy. Please try again shortly.');
      activeJobs += 1; occupied = true;
      const images = await loadQuizImages(quiz, controller.signal);
      const html = await buildQuizPdfHtml(quiz, kind, images);
      const code = String(quiz.assessmentCode || `quiz-${req.params.id}`).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 70);
      const filename = `${code}-${kind}.pdf`;
      if (req.query.format === 'preview') {
        if (controller.signal.aborted || res.destroyed) return;
        return res.status(200).json({ html, filename });
      }
      const buffer = await renderPdf(html, code, controller.signal);
      if (res.destroyed) return;
      if (controller.signal.aborted) throw fail(503, 'The download took too long. Please try again.');
      if (buffer.subarray(0, 5).toString() !== '%PDF-') throw new Error('Chromium did not return a PDF');
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Content-Length': String(buffer.length), 'X-Content-Type-Options': 'nosniff' });
      return res.status(200).send(buffer);
    } catch (error) {
      if (controller.signal.aborted && !res.destroyed) error = fail(503, 'The download took too long. Please try again.');
      // Do not log quiz contents, user credentials or raw signed image URLs.
      console.error('Quiz PDF download failed:', { quizId: req.params.id, kind, name: error.name, status: error.status || 500, message: error.status ? error.message : String(error.message || '').split('\n')[0].slice(0, 200) });
      if (!res.headersSent && !res.destroyed) return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to prepare the PDF. Please try again.' });
    } finally {
      clearTimeout(deadline);
      controller.abort();
      res.off('close', cancelOnClose);
      if (occupied) activeJobs -= 1;
    }
  });
}
