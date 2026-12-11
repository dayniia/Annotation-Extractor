/**
 * app.js — Highlight Extractor frontend logic
 * Milestone 11 — full annotation extractor.
 */

// ── State ──────────────────────────────────────────────────────────────────
const state = {
  highlights: [],
  summary: null,
  viewMode: 'location',
  selectedFormat: 'pdf',
  fileName: '',
  sourceFormat: '',       // 'pdf' | 'docx' detected from uploaded file
  filters: { type: 'all', color: 'all', pageFrom: null, pageTo: null },
  isDemoFile: false,      // true when demo PDF is loaded
  pdfViewerEnabled: true,
  pdfDocument: null,
  pdfPageViews: new Map(),
  pdfHighlightRects: new Map(),
  pdfObserver: null,
  pdfScale: 1,
  currentPdfPage: 1,
  pendingSelection: null,
  editingHighlightId: null,
};

// ── Auth ─────────────────────────────────────────────────────────────────────
function getAuthHeader() {
  const key = localStorage.getItem('APP_API_KEY');
  return key ? { 'X-API-Key': key } : {};
}

// ── DOM helpers ────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const views = {
  upload:     $('view-upload'),
  processing: $('view-processing'),
  error:      $('view-error'),
  results:    $('view-results'),
};

function showView(name) {
  Object.entries(views).forEach(([k, el]) => el.classList.toggle('hidden', k !== name));
}

// ── Upload zone ────────────────────────────────────────────────────────────
const uploadZone = $('upload-zone');
const fileInput  = $('file-input');

uploadZone.addEventListener('click', (e) => {
  if (!e.target.closest('button') && !e.target.closest('input')) fileInput.click();
});
uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});
fileInput.addEventListener('change', () => { if (fileInput.files[0]) handleFile(fileInput.files[0]); });
$('btn-browse').addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });

// ── Demo file button ────────────────────────────────────────────────────────
$('btn-demo').addEventListener('click', async (e) => {
  e.stopPropagation();
  $('btn-demo').disabled = true;
  $('btn-demo').textContent = '⏳ Loading…';
  try {
    const res = await fetch('/static/demo.pdf');
    const blob = await res.blob();
    const file = new File([blob], 'demo-annotations.pdf', { type: 'application/pdf' });
    state.isDemoFile = true;   // mark as demo before handleFile clears it
    await handleFile(file);
  } catch (err) {
    alert('Could not load demo file: ' + err.message);
  } finally {
    $('btn-demo').disabled = false;
    $('btn-demo').textContent = '🧪 Try demo file';
  }
});

// ── File handling ──────────────────────────────────────────────────────────
async function handleFile(file) {
  state._lastFile = file;   // store for DOCX re-extraction
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['pdf', 'docx'].includes(ext)) {
    showError('Unsupported file type', `Only PDF and DOCX files are supported. Got ".${ext}".`);
    return;
  }

  state.fileName = file.name;
  state.sourceFormat = ext;
  // Preserve isDemoFile flag if it was set by btn-demo before calling this
  // (we only clear it for non-demo user files)
  if (file.name !== 'demo-annotations.pdf') state.isDemoFile = false;
  state.highlights = [];
  state.summary = null;
  state.viewMode = 'location';
  state.filters = { type: 'all', color: 'all', pageFrom: null, pageTo: null };

  $('processing-filename').textContent = file.name;
  showView('processing');

  const formData = new FormData();
  formData.append('file', file);
  // Formatting is handled reactively after results — always send false initially
  formData.append('include_formatting', false);

  try {
    const res = await fetch('/extract', {
      method: 'POST',
      body: formData,
      headers: getAuthHeader()
    });
    if (res.status === 401) { localStorage.removeItem('APP_API_KEY'); throw new Error('Invalid API Key.'); }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || 'Extraction failed');
    }
    state.highlights = await res.json();
    setupResultsPage();
    renderResults();
    showView('results');
    await setupPdfViewer(file);
  } catch (err) {
    showError('Extraction failed', err.message);
  }
}

// ── Set up results page based on source format ────────────────────────────
function setupResultsPage() {
  $('pdf-workspace').classList.toggle('no-pdf', state.sourceFormat !== 'pdf');
  $('pdf-viewer-toggle-label').classList.toggle('hidden', state.sourceFormat !== 'pdf');
  $('pdf-viewer-toggle').checked = state.pdfViewerEnabled;
  applyPdfViewerVisibility();
  // Show DOCX formatting toggle only for DOCX files
  const docxGroup = $('docx-formatting-group');
  if (docxGroup) {
    docxGroup.style.display = state.sourceFormat === 'docx' ? 'flex' : 'none';
  }

  // Populate dynamic filters
  populateFilters();
  
  // Reset filter inputs
  if ($('filter-type')) $('filter-type').value = 'all';
  if ($('filter-color')) $('filter-color').value = 'all';
  if ($('filter-page-from')) $('filter-page-from').value = '';
  if ($('filter-page-to')) $('filter-page-to').value = '';
  if ($('include-formatting-chk')) $('include-formatting-chk').checked = false;
  
  // AI summary section reset
  hideAiSummary();
  const btnAi = $('btn-ai');
  if (btnAi) { btnAi.classList.remove('active'); btnAi.textContent = '✨ Summarize with AI'; btnAi.disabled = false; }
}

// ── DOCX formatting toggle (re-extract) ──────────────────────────────────
if ($('include-formatting-chk')) {
  $('include-formatting-chk').addEventListener('change', async () => {
    if (state.sourceFormat !== 'docx' || !state.fileName) return;
    // Re-upload the cached file with new setting
    // We need to keep the original file object; store it
    if (!state._lastFile) return;
    
    $('processing-filename').textContent = state.fileName;
    showView('processing');
    
    const formData = new FormData();
    formData.append('file', state._lastFile);
    formData.append('include_formatting', $('include-formatting-chk').checked);
    
    try {
      const res = await fetch('/extract', {
        method: 'POST',
        body: formData,
        headers: getAuthHeader()
      });
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Re-extraction failed'); }
      state.highlights = await res.json();
      state.summary = null;
      populateFilters();
      renderResults();
      showView('results');
    } catch (err) {
      showView('results');
      alert('Re-extraction failed: ' + err.message);
    }
  });
}

// ── Filters ────────────────────────────────────────────────────────────────
function populateFilters() {
  const types = new Set();
  const colors = new Set();
  state.highlights.forEach(h => {
    types.add(h.annotation_type || 'highlight');
    colors.add(h.color);
  });

  const typeSelect = $('filter-type');
  if (typeSelect) {
    typeSelect.innerHTML = '<option value="all">All Types</option>';
    Array.from(types).sort().forEach(t => {
      typeSelect.innerHTML += `<option value="${t}">${t.charAt(0).toUpperCase() + t.slice(1)}</option>`;
    });
  }

  const colorSelect = $('filter-color');
  if (colorSelect) {
    colorSelect.innerHTML = '<option value="all">All Colors</option>';
    Array.from(colors).sort().forEach(c => {
      const label = c.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
      colorSelect.innerHTML += `<option value="${c}">${label}</option>`;
    });
  }
}

if ($('filter-type')) $('filter-type').addEventListener('change', e => { state.filters.type = e.target.value; renderResults(); });
if ($('filter-color')) $('filter-color').addEventListener('change', e => { state.filters.color = e.target.value; renderResults(); });
if ($('filter-page-from')) $('filter-page-from').addEventListener('input', e => { state.filters.pageFrom = e.target.value ? parseInt(e.target.value) : null; renderResults(); });
if ($('filter-page-to')) $('filter-page-to').addEventListener('input', e => { state.filters.pageTo = e.target.value ? parseInt(e.target.value) : null; renderResults(); });

function getFilteredHighlights() {
  return state.highlights.filter(h => {
    if (state.filters.type !== 'all' && (h.annotation_type || 'highlight') !== state.filters.type) return false;
    if (state.filters.color !== 'all' && h.color !== state.filters.color) return false;
    
    // Page range — extract page number from location like "page 4"
    if (state.filters.pageFrom || state.filters.pageTo) {
      const match = h.location.match(/page\s+(\d+)/i);
      const pageNum = match ? parseInt(match[1]) : null;
      if (pageNum !== null) {
        if (state.filters.pageFrom && pageNum < state.filters.pageFrom) return false;
        if (state.filters.pageTo && pageNum > state.filters.pageTo) return false;
      }
    }
    return true;
  });
}

// ── Error view ─────────────────────────────────────────────────────────────
function showError(title, message) {
  $('error-title').textContent = title;
  $('error-message').textContent = message;
  showView('error');
}

$('btn-retry').addEventListener('click', () => { fileInput.value = ''; showView('upload'); });

// ── Results rendering ──────────────────────────────────────────────────────
function renderResults() {
  const filtered = getFilteredHighlights();
  $('result-count').textContent = `${filtered.length} annotation${filtered.length !== 1 ? 's' : ''}`;
  $('panel-result-count').textContent = filtered.length;

  // Filename + optional demo link
  const filenameEl = $('result-filename');
  filenameEl.textContent = state.fileName;
  const existingLink = document.getElementById('view-original-pdf-link');
  if (existingLink) existingLink.remove();
  if (state.isDemoFile) {
    const link = document.createElement('a');
    link.id = 'view-original-pdf-link';
    link.href = '/static/demo.pdf';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'View original PDF ↗';
    link.style.cssText = 'margin-left:10px; font-size:0.78rem; color:var(--accent-light); text-decoration:none; border-bottom:1px solid var(--accent-light);';
    filenameEl.insertAdjacentElement('afterend', link);
  }

  renderByLocation(filtered);
}

function renderByLocation(filtered) {
  const container = $('highlights-container');
  container.innerHTML = '';

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state"><span class="empty-icon">🔍</span><p>No annotations match your filters.</p></div>`;
    return;
  }

  const groups = new Map();
  for (const h of filtered) {
    if (!groups.has(h.location)) groups.set(h.location, []);
    groups.get(h.location).push(h);
  }

  let delay = 0;
  for (const [location, items] of groups) {
    const group = document.createElement('div');
    group.className = 'location-group';
    group.innerHTML = `<div class="location-header"><h3>${escHtml(formatLocation(location))}</h3><div class="location-divider"></div></div>`;
    for (const h of items) { group.appendChild(buildHighlightCard(h, delay)); delay += 30; }
    container.appendChild(group);
  }
}

// ── Format timestamp as YYYY-MM-DD HH:mm ──────────────────────────────────
function formatTimestamp(ts) {
  if (!ts) return null;
  try {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return null;
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    const hr = String(d.getHours()).padStart(2, '0');
    const mn = String(d.getMinutes()).padStart(2, '0');
    return `${yr}-${mo}-${dy} ${hr}:${mn}`;
  } catch (e) { return null; }
}

function buildHighlightCard(h, delayMs = 0) {
  const card = document.createElement('div');
  const colorClass = 'color-' + h.color.replace(/[^a-z0-9_]/g, '');
  card.className = `highlight-card ${colorClass}`;
  card.style.animationDelay = `${delayMs}ms`;

  const colorLabel = h.color.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const atype = h.annotation_type || 'highlight';

  const typeColors = { highlight: '#f59e0b', underline: '#3b82f6', strikeout: '#ef4444', note: '#8b5cf6' };
  const typeBg = typeColors[atype] || '#6b7280';

  const typeBadge = `<span style="padding:2px 7px; border-radius:4px; font-size:0.7rem; font-weight:600; background:${typeBg}20; color:${typeBg}; border:1px solid ${typeBg}40; letter-spacing:0.03em;">${atype.toUpperCase()}</span>`;

  const ts = formatTimestamp(h.timestamp);
  const tsBadge = ts
    ? `<span style="font-size:0.75rem;color:var(--text-muted)">🕒 ${escHtml(ts)}</span>`
    : `<span style="font-size:0.75rem;color:var(--text-muted)" title="No timestamp stored">🕒 —</span>`;

  card.innerHTML = `
    <div class="color-swatch"></div>
    <div class="card-body">
      <button class="card-jump" type="button" aria-label="Go to ${escHtml(h.location)}: ${escHtml(h.text)}">
        <p class="card-text">${escHtml(h.text)}</p>
        <div class="card-meta">
          ${typeBadge}
          <span class="color-badge"><span class="color-dot"></span>${escHtml(colorLabel)}</span>
          ${tsBadge}
          <span style="margin-left:auto; font-size:0.75rem; color:var(--text-muted);">${escHtml(h.location)}</span>
        </div>
        ${h.note ? `<div class="card-note">💬 ${escHtml(h.note)}</div>` : ''}
      </button>
      <div class="card-actions">
        <button class="card-action edit" type="button">Edit</button>
        <button class="card-action delete" type="button">Remove</button>
      </div>
    </div>`;
  card.querySelector('.card-jump').addEventListener('click', () => goToHighlight(h));
  card.querySelector('.edit').addEventListener('click', () => openEditHighlight(h));
  card.querySelector('.delete').addEventListener('click', () => removeHighlight(h));
  return card;
}

// ── Integrated PDF viewer ──────────────────────────────────────────────────
async function setupPdfViewer(file) {
  resetPdfViewer();
  if (state.sourceFormat !== 'pdf') return;

  const viewer = $('pdf-viewer');
  if (!window.pdfjsLib) {
    viewer.textContent = 'The PDF viewer could not be loaded. Check your connection and reload the page.';
    $('pdf-selection-status').textContent = 'PDF viewer unavailable.';
    return;
  }

  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    state.pdfDocument = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    if (state.pdfViewerEnabled) await renderPdfDocumentPages();
    else updatePdfPageIndicator();
  } catch (err) {
    viewer.textContent = `Could not display this PDF: ${err.message}`;
    $('pdf-selection-status').textContent = 'PDF viewer unavailable.';
  }
}

function resetPdfViewer() {
  if (state.pdfObserver) state.pdfObserver.disconnect();
  if (state.pdfDocument) state.pdfDocument.destroy();
  state.pdfDocument = null;
  state.pdfObserver = null;
  state.pdfScale = 0;
  state.activeHighlightId = null;
  state.pdfPageViews.clear();
  state.pdfHighlightRects.clear();
  state.pendingSelection = null;
  state.currentPdfPage = 1;
  $('pdf-viewer').innerHTML = '';
  $('btn-add-highlight').disabled = true;
  updatePdfPageIndicator();
  applyPdfViewerVisibility();
}

async function renderPdfDocumentPages() {
  if (!state.pdfDocument) return;
  if (state.pdfObserver) state.pdfObserver.disconnect();
  state.pdfPageViews.clear();
  state.pdfHighlightRects.clear();
  const viewer = $('pdf-viewer');
  viewer.innerHTML = '';

  if (!state.pdfScale) {
    const firstPage = await state.pdfDocument.getPage(1);
    const baseViewport = firstPage.getViewport({ scale: 1 });
    state.pdfScale = Math.min(1.35, Math.max(0.65, (viewer.clientWidth - 36) / baseViewport.width));
  }

  for (let pageNumber = 1; pageNumber <= state.pdfDocument.numPages; pageNumber++) {
    const page = await state.pdfDocument.getPage(pageNumber);
    const viewport = page.getViewport({ scale: state.pdfScale });
    const shell = document.createElement('div');
    shell.className = 'pdf-page';
    shell.dataset.pageNumber = pageNumber;
    shell.style.width = `${viewport.width}px`;
    shell.style.height = `${viewport.height}px`;

    const canvas = document.createElement('canvas');
    const highlightLayer = document.createElement('div');
    highlightLayer.className = 'pdf-highlight-layer';
    const textLayer = document.createElement('div');
    textLayer.className = 'pdf-text-layer';
    textLayer.style.width = `${viewport.width}px`;
    textLayer.style.height = `${viewport.height}px`;
    textLayer.style.setProperty('--scale-factor', String(state.pdfScale));
    shell.append(canvas, highlightLayer, textLayer);
    viewer.appendChild(shell);
    state.pdfPageViews.set(pageNumber, {
      page, shell, canvas, highlightLayer, textLayer, viewport, scale: state.pdfScale, rendered: false, renderPromise: null,
    });
  }

  const renderVisiblePage = entry => {
    const pageNumber = Number(entry.target.dataset.pageNumber);
    renderPdfPage(pageNumber).catch(err => {
      entry.target.textContent = `Page ${pageNumber} could not be rendered: ${err.message}`;
    });
  };
  if ('IntersectionObserver' in window) {
    state.pdfObserver = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting);
      visible.forEach(renderVisiblePage);
      if (visible.length) {
        const current = visible.sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        state.currentPdfPage = Number(current.target.dataset.pageNumber);
        updatePdfPageIndicator();
      }
    }, { root: viewer, rootMargin: '350px 0px', threshold: 0.05 });
    state.pdfPageViews.forEach(({ shell }) => state.pdfObserver.observe(shell));
  } else {
    for (let pageNumber = 1; pageNumber <= state.pdfDocument.numPages; pageNumber++) {
      await renderPdfPage(pageNumber);
    }
  }
  await renderPdfPage(1);
  updatePdfPageIndicator();
}

async function renderPdfPage(pageNumber) {
  const pageView = state.pdfPageViews.get(pageNumber);
  if (!pageView || pageView.rendered) return;
  if (pageView.renderPromise) return pageView.renderPromise;

  pageView.renderPromise = (async () => {
    const pixelRatio = window.devicePixelRatio || 1;
    pageView.canvas.width = Math.ceil(pageView.viewport.width * pixelRatio);
    pageView.canvas.height = Math.ceil(pageView.viewport.height * pixelRatio);
    pageView.canvas.style.width = `${pageView.viewport.width}px`;
    pageView.canvas.style.height = `${pageView.viewport.height}px`;
    const context = pageView.canvas.getContext('2d');
    const textContent = await pageView.page.getTextContent();
    const renderTask = pageView.page.render({
      canvasContext: context,
      viewport: pageView.viewport,
      transform: pixelRatio === 1 ? null : [pixelRatio, 0, 0, pixelRatio, 0, 0],
    });
    const textTask = pdfjsLib.renderTextLayer({
      textContent,
      container: pageView.textLayer,
      viewport: pageView.viewport,
      textDivs: [],
    });
    await Promise.all([renderTask.promise, textTask.promise || textTask]);
    pageView.rendered = true;
    pageView.textIndex = createPdfTextIndex(pageView.textLayer);
    drawPdfHighlights(pageNumber);
  })();
  return pageView.renderPromise;
}

function createPdfTextIndex(textLayer) {
  const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let normalized = '';
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent || '';
    for (let offset = 0; offset < text.length; offset++) {
      if (/\s/.test(text[offset])) continue;
      normalized += text[offset].toLowerCase();
      nodes.push({ node, offset });
    }
  }
  return { normalized, nodes };
}

function getPdfTextRects(pageView, text) {
  const index = pageView.textIndex;
  const needle = String(text).toLowerCase().replace(/\s/g, '');
  if (!needle || !index || !index.normalized) return [];
  const start = index.normalized.indexOf(needle);
  if (start < 0) return [];

  const first = index.nodes[start];
  const last = index.nodes[start + needle.length - 1];
  const range = document.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset + 1);
  const pageRect = pageView.shell.getBoundingClientRect();
  return Array.from(range.getClientRects()).map(rect => ({
    left: rect.left - pageRect.left,
    top: rect.top - pageRect.top,
    width: rect.width,
    height: rect.height,
  })).filter(rect => rect.width > 0 && rect.height > 0);
}

function drawPdfHighlights(pageNumber) {
  const pageView = state.pdfPageViews.get(pageNumber);
  if (!pageView || !pageView.rendered) return;
  pageView.highlightLayer.innerHTML = '';

  for (const highlight of state.highlights) {
    const highlightPage = getPageNumber(highlight.location);
    if (highlightPage !== pageNumber) continue;

    if (!highlight._pdfRects) {
      const screenRects = getPdfTextRects(pageView, highlight._anchorText || highlight.text);
      if (!screenRects.length) continue;
      highlight._pdfRects = screenRects.map(rect => ({
        left: rect.left / pageView.scale,
        top: rect.top / pageView.scale,
        width: rect.width / pageView.scale,
        height: rect.height / pageView.scale,
      }));
    }

    const color = highlightColor(highlight.color);
    const screenRects = highlight._pdfRects.map(rect => ({
      left: rect.left * pageView.scale,
      top: rect.top * pageView.scale,
      width: rect.width * pageView.scale,
      height: rect.height * pageView.scale,
    }));
    state.pdfHighlightRects.set(highlight.id, { pageNumber, rects: screenRects });
    screenRects.forEach(rect => {
      const mark = document.createElement('div');
      mark.className = `pdf-highlight-mark${state.activeHighlightId === highlight.id ? ' active' : ''}`;
      mark.dataset.highlightId = highlight.id;
      mark.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;background:${color};`;
      pageView.highlightLayer.appendChild(mark);
    });
  }
}

function redrawPdfHighlights() {
  state.pdfPageViews.forEach((_, pageNumber) => drawPdfHighlights(pageNumber));
}

function highlightColor(color) {
  const colors = {
    yellow: '#facc15', green: '#4ade80', cyan: '#22d3ee', turquoise: '#2dd4bf',
    pink: '#f472b6', red: '#f87171', dark_red: '#dc2626', blue: '#60a5fa',
    dark_blue: '#3b82f6', teal: '#14b8a6', violet: '#a78bfa',
    dark_yellow: '#f59e0b', gray_50: '#9ca3af', gray_25: '#d1d5db',
    black: '#6b7280', white: '#f3f4f6',
  };
  return colors[color] || colors.yellow;
}

function getPageNumber(location) {
  const match = String(location || '').match(/page\s+(\d+)/i);
  return match ? Number(match[1]) : null;
}

async function goToHighlight(highlight) {
  const pageNumber = getPageNumber(highlight.location);
  const pageView = pageNumber && state.pdfPageViews.get(pageNumber);
  if (!pageView) return;
  state.activeHighlightId = highlight.id;
  await renderPdfPage(pageNumber);
  redrawPdfHighlights();
  const viewer = $('pdf-viewer');
  const viewerRect = viewer.getBoundingClientRect();
  const pageRect = pageView.shell.getBoundingClientRect();
  const geometry = state.pdfHighlightRects.get(highlight.id);
  const targetTop = geometry ? geometry.rects[0].top : 0;
  viewer.scrollTo({
    top: viewer.scrollTop + pageRect.top - viewerRect.top + targetTop - 48,
    behavior: 'smooth',
  });
  state.currentPdfPage = pageNumber;
  updatePdfPageIndicator();
}

function updatePdfPageIndicator() {
  const total = state.pdfDocument ? state.pdfDocument.numPages : 1;
  $('pdf-page-indicator').textContent = `Page ${state.currentPdfPage} of ${total}`;
  $('pdf-prev-page').disabled = state.currentPdfPage <= 1;
  $('pdf-next-page').disabled = state.currentPdfPage >= total;
}

function scrollToPdfPage(pageNumber) {
  if (!state.pdfPageViews.has(pageNumber)) return;
  const viewer = $('pdf-viewer');
  const pageView = state.pdfPageViews.get(pageNumber);
  viewer.scrollTo({
    top: viewer.scrollTop + pageView.shell.getBoundingClientRect().top - viewer.getBoundingClientRect().top,
    behavior: 'smooth',
  });
  state.currentPdfPage = pageNumber;
  updatePdfPageIndicator();
}

$('pdf-prev-page').addEventListener('click', () => scrollToPdfPage(state.currentPdfPage - 1));
$('pdf-next-page').addEventListener('click', () => scrollToPdfPage(state.currentPdfPage + 1));
$('pdf-zoom-in').addEventListener('click', async () => {
  if (!state.pdfDocument) return;
  state.pdfScale = Math.min(3, state.pdfScale * 1.15);
  await renderPdfDocumentPages();
});
$('pdf-zoom-out').addEventListener('click', async () => {
  if (!state.pdfDocument) return;
  state.pdfScale = Math.max(0.5, state.pdfScale / 1.15);
  await renderPdfDocumentPages();
});

$('pdf-viewer-toggle').addEventListener('change', async event => {
  state.pdfViewerEnabled = event.target.checked;
  applyPdfViewerVisibility();
  if (state.pdfViewerEnabled && state.pdfDocument && !state.pdfPageViews.size) {
    try {
      await renderPdfDocumentPages();
    } catch (err) {
      $('pdf-viewer').textContent = `Could not display this PDF: ${err.message}`;
      $('pdf-selection-status').textContent = 'PDF viewer unavailable.';
    }
  }
});

function applyPdfViewerVisibility() {
  const isPdf = state.sourceFormat === 'pdf';
  const isVisible = isPdf && state.pdfViewerEnabled;
  $('pdf-workspace').classList.toggle('viewer-hidden', isPdf && !state.pdfViewerEnabled);
  if (!isVisible) {
    state.pendingSelection = null;
    $('btn-add-highlight').disabled = true;
  }
  $('pdf-selection-status').textContent = isVisible
    ? 'Select text in the PDF to add a highlight.'
    : 'PDF viewer is turned off.';
}

document.addEventListener('selectionchange', () => {
  const selection = window.getSelection();
  const selectedText = selection ? selection.toString().trim() : '';
  const textLayer = selection?.anchorNode?.parentElement?.closest('.pdf-text-layer');
  const endTextLayer = selection?.focusNode?.parentElement?.closest('.pdf-text-layer');
  const pageView = textLayer && state.pdfPageViews.get(Number(textLayer.closest('.pdf-page').dataset.pageNumber));
  if (!selectedText || !selection.rangeCount || !pageView || endTextLayer !== textLayer) {
    state.pendingSelection = null;
    $('btn-add-highlight').disabled = true;
    $('pdf-selection-status').textContent = selectedText && textLayer && endTextLayer !== textLayer
      ? 'Select text on a single page.'
      : 'Select text in the PDF to add a highlight.';
    return;
  }
  const pageRect = pageView.shell.getBoundingClientRect();
  const rects = Array.from(selection.getRangeAt(0).getClientRects()).map(rect => ({
    left: rect.left - pageRect.left, top: rect.top - pageRect.top,
    width: rect.width, height: rect.height,
  })).filter(rect => rect.width > 0 && rect.height > 0);
  state.pendingSelection = { text: selectedText, pageNumber: Number(pageView.shell.dataset.pageNumber), rects };
  $('btn-add-highlight').disabled = !rects.length;
  $('pdf-selection-status').textContent = `Selected ${selectedText.length} characters on page ${state.pendingSelection.pageNumber}.`;
});

$('btn-add-highlight').addEventListener('click', () => {
  const selected = state.pendingSelection;
  if (!selected || !selected.rects.length) return;
  const pageView = state.pdfPageViews.get(selected.pageNumber);
  const highlight = {
    id: crypto.randomUUID ? crypto.randomUUID() : `added-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    source_format: 'pdf',
    annotation_type: 'highlight',
    location: `page ${selected.pageNumber}`,
    color: 'yellow',
    text: selected.text,
    note: null,
    timestamp: new Date().toISOString(),
    order: state.highlights.length,
    _anchorText: selected.text,
    _pdfRects: selected.rects.map(rect => ({
      left: rect.left / pageView.scale, top: rect.top / pageView.scale,
      width: rect.width / pageView.scale, height: rect.height / pageView.scale,
    })),
  };
  state.highlights.push(highlight);
  state.summary = null;
  state.filters = { type: 'all', color: 'all', pageFrom: null, pageTo: null };
  $('filter-type').value = 'all';
  $('filter-color').value = 'all';
  $('filter-page-from').value = '';
  $('filter-page-to').value = '';
  populateFilters();
  renderResults();
  redrawPdfHighlights();
  state.activeHighlightId = highlight.id;
  redrawPdfHighlights();
  state.pendingSelection = null;
  window.getSelection().removeAllRanges();
  $('btn-add-highlight').disabled = true;
  $('pdf-selection-status').textContent = 'Highlight added. Select more text to add another.';
});
$('btn-add-highlight').addEventListener('mousedown', event => event.preventDefault());

function openEditHighlight(highlight) {
  state.editingHighlightId = highlight.id;
  $('edit-highlight-text').value = highlight.text;
  $('edit-highlight-color').value = highlight.color;
  $('edit-highlight-note').value = highlight.note || '';
  $('edit-highlight-dialog').showModal();
}

function removeHighlight(highlight) {
  if (!confirm('Remove this annotation from the list and exports?')) return;
  state.highlights = state.highlights.filter(item => item.id !== highlight.id);
  state.pdfHighlightRects.delete(highlight.id);
  if (state.activeHighlightId === highlight.id) state.activeHighlightId = null;
  state.summary = null;
  populateFilters();
  renderResults();
  redrawPdfHighlights();
}

$('edit-highlight-form').addEventListener('submit', event => {
  event.preventDefault();
  const highlight = state.highlights.find(item => item.id === state.editingHighlightId);
  if (!highlight) return;
  highlight.text = $('edit-highlight-text').value.trim();
  highlight.color = $('edit-highlight-color').value;
  highlight.note = $('edit-highlight-note').value.trim() || null;
  state.summary = null;
  populateFilters();
  renderResults();
  redrawPdfHighlights();
  $('edit-highlight-dialog').close();
});
$('btn-cancel-edit').addEventListener('click', () => $('edit-highlight-dialog').close());

// ── AI Summarize ───────────────────────────────────────────────────────────
const btnAi = $('btn-ai');
btnAi.addEventListener('click', toggleAiSummarize);

async function toggleAiSummarize() {
  if (state.viewMode === 'summary') {
    state.viewMode = 'location';
    btnAi.classList.remove('active');
    btnAi.textContent = '✨ Summarize with AI';
    hideAiSummary();
    renderResults();
    return;
  }

  if (state.summary) {
    state.viewMode = 'summary';
    btnAi.classList.add('active');
    btnAi.textContent = '↩ Hide Summary';
    showAiSummary(state.summary);
    return;
  }

  btnAi.disabled = true;
  btnAi.textContent = '⏳ Summarizing…';

  const container = $('highlights-container');
  container.innerHTML = `
    <div class="ai-loading">
      <div class="spinner"></div>
      <span>Generating summarization...</span>
    </div>
    ${Array(3).fill('<div class="skeleton" style="margin-bottom:12px;height:80px;border-radius:10px"></div>').join('')}`;

  try {
    const res = await fetch('/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({ highlights: getFilteredHighlights() }),
    });

    if (res.status === 401) { localStorage.removeItem('APP_API_KEY'); throw new Error('Invalid API Key.'); }
    if (res.status === 503) {
      alert('AI summary is not available: GEMINI_API_KEY is not set on the server.\n\nSet it before starting uvicorn:\n  set GEMINI_API_KEY=your_key\n  uvicorn api.main:app --reload');
      throw new Error('API key not configured');
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || 'AI summary failed');
    }

    const data = await res.json();
    state.summary = data.summary;
    state.viewMode = 'summary';
    btnAi.classList.add('active');
    btnAi.textContent = '↩ Hide Summary';
    renderResults();
    showAiSummary(state.summary);
  } catch (err) {
    state.viewMode = 'location';
    btnAi.classList.remove('active');
    btnAi.textContent = '✨ Summarize with AI';
    renderResults();
    if (err.message !== 'API key not configured') alert('AI summary failed: ' + err.message);
  } finally {
    btnAi.disabled = false;
  }
}

function showAiSummary(text) {
  const el = $('ai-summary-container');
  if (!el) return;
  $('ai-summary-text').textContent = text;
  el.classList.remove('hidden');
  // Scroll smoothly to the summary
  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}

function hideAiSummary() {
  const el = $('ai-summary-container');
  if (el) el.classList.add('hidden');
}

// ── Copy summary ───────────────────────────────────────────────────────────
if ($('btn-copy-summary')) {
  $('btn-copy-summary').addEventListener('click', async () => {
    if (!state.summary) return;
    try {
      await navigator.clipboard.writeText(state.summary);
      const btn = $('btn-copy-summary');
      btn.textContent = '✅ Copied!';
      setTimeout(() => { btn.textContent = '📋 Copy'; }, 2000);
    } catch (e) {
      alert('Could not copy to clipboard.');
    }
  });
}

// ── Download summary as PDF ─────────────────────────────────────────────────
if ($('btn-download-summary')) {
  $('btn-download-summary').addEventListener('click', async () => {
    if (!state.summary) return;
    const btn = $('btn-download-summary');
    btn.disabled = true;
    btn.textContent = '⏳ Generating…';
    try {
      // Build a synthetic "highlight" list with the summary text, exported as PDF
      const syntheticHighlight = [{
        id: 'summary-1',
        source_format: 'summary',
        annotation_type: 'note',
        location: 'AI Summary',
        color: 'yellow',
        text: state.summary,
        note: null,
        timestamp: new Date().toISOString(),
        order: 0,
      }];
      const res = await fetch('/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ highlights: syntheticHighlight, format: 'pdf', template: 'reading_notes' }),
      });
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'PDF generation failed'); }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'ai-summary.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('PDF download failed: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download PDF';
    }
  });
}

// ── Export ─────────────────────────────────────────────────────────────────
document.querySelectorAll('.format-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.format-pill').forEach(p => p.classList.remove('selected'));
    pill.classList.add('selected');
    state.selectedFormat = pill.dataset.format;
  });
});

$('btn-download').addEventListener('click', downloadExport);

async function downloadExport() {
  const btn = $('btn-download');
  btn.disabled = true;
  btn.textContent = '⏳ Generating…';

  try {
    const res = await fetch('/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify({
        highlights: getFilteredHighlights(),
        format: state.selectedFormat,
        template: $('export-template') ? $('export-template').value : 'simple'
      }),
    });

    if (res.status === 401) { localStorage.removeItem('APP_API_KEY'); throw new Error('Invalid API Key.'); }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || 'Export failed');
    }

    const blob = await res.blob();
    const contentDisp = res.headers.get('Content-Disposition') || '';
    const match = contentDisp.match(/filename="?([^"]+)"?/);
    const defaultExt = state.selectedFormat === 'anki' ? 'txt' : state.selectedFormat;
    const filename = match ? match[1] : `highlights.${defaultExt}`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert('Export failed: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '⬇ Download';
  }
}

// ── New file ───────────────────────────────────────────────────────────────
$('btn-new-file').addEventListener('click', () => {
  fileInput.value = '';
  resetPdfViewer();
  state.highlights = [];
  state.summary = null;
  state.viewMode = 'location';
  state.filters = { type: 'all', color: 'all', pageFrom: null, pageTo: null };
  state._lastFile = null;
  btnAi.classList.remove('active');
  btnAi.textContent = '✨ Summarize with AI';
  showView('upload');
});

// ── Helpers ────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatLocation(loc) {
  return loc.charAt(0).toUpperCase() + loc.slice(1);
}

// ── Init ───────────────────────────────────────────────────────────────────
showView('upload');
