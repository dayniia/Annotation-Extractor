# Annotation Extractor

[![CI](https://github.com/dayniia/Annotation-Extractor/actions/workflows/ci.yml/badge.svg)](https://github.com/dayniia/Annotation-Extractor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**[🔗 Live Demo](https://annotation-extractor.onrender.com/)** &nbsp;|&nbsp; Python 3.10+ &nbsp;|&nbsp; PDF & DOCX

I read most books in softcopy — PDFs, ebooks, DOCX — and I highlight heavily while I read. Different colors mean different things to me: yellow for key ideas, green for quotes I want to remember, pink for questions, cyan for definitions. The problem is that those highlights stay buried in the document. This tool was built to pull all of them out into one structured place, so I can review a book's worth of notes without reopening the file and scrolling through 300 pages to find what I marked.

---

## Features

| Feature | Status |
|---|---|
| PDF annotation extraction (highlights, underlines, strikeouts, text notes) | ✅ |
| Scanned/image PDF detection (graceful failure) | ✅ |
| DOCX highlight extraction (WD_COLOR_INDEX, run merging) | ✅ |
| Unified schema (source-format-agnostic output) | ✅ |
| Markdown, PDF, and DOCX export | ✅ |
| Anki flashcard and Notion-flavored Markdown export | ✅ |
| Web UI (FastAPI + Vanilla JS) with interactive filtering | ✅ |
| Toggleable PDF viewer with add, edit, remove, and jump-to-highlight controls | ✅ |
| AI thematic clustering & summarization via Gemini | ✅ |
| CLI (`extract <file> --export md,anki`) | ✅ |

---

## Installation

```bash
# Core CLI (PDF + DOCX extraction, non-AI exports)
pip install -e .

# With AI organization support
pip install -e ".[ai]"

# Install API requirements for the Web UI
pip install -r requirements-api.txt
```

---

## Web UI (Recommended)

**Try it live:** [https://annotation-extractor.onrender.com/](https://annotation-extractor.onrender.com/)

Or run locally:

```bash
uvicorn api.main:app --reload --host 127.0.0.1 --port 8000
```
Then open `http://127.0.0.1:8000` in your browser.

**Note on AI Summarization:** To use the AI summary feature in the UI, you must create a `.env` file in the project root and add your Gemini API key. See `.env.example` for details.

---

## CLI Quick Start

Two ready-to-run sample files live in [`examples/`](examples/):

```bash
# Print extracted highlights as Markdown to stdout
extract examples/sample.pdf

# Export to a Markdown file
extract examples/sample.pdf --export md --out ./output

# Try the DOCX extractor
extract examples/sample.docx --export md --out ./output

# Export with AI clustering (requires GEMINI_API_KEY)
export GEMINI_API_KEY=your_key_here
extract examples/sample.pdf --export md --organize

# Dump raw JSON schema
extract examples/sample.docx --json
```

---

## Output Schema

Every annotation (regardless of source format) is represented as:

```json
{
  "id": "uuid-string",
  "source_format": "pdf",
  "annotation_type": "highlight",
  "location": "page 4",
  "color": "yellow",
  "text": "The highlighted text",
  "note": "Attached comment, or null",
  "timestamp": "2026-07-12T19:46:23Z",
  "order": 0
}
```

For DOCX files, `color` is a color name string (e.g. `"yellow"`, `"cyan"`) and `location` is `"paragraph 12"`.

---

## Known Limitations

- **Scanned PDFs**: Pages with no text layer are detected and skipped with a warning. OCR is not performed.
- **PDF viewer edits**: Added and edited annotations are reflected in the highlights list and exports; the uploaded source PDF itself is not modified.
- **DOCX comments**: Comment threading is not yet extracted (noted as future work). Only the highlight text and color are captured.
- **Complex DOCX formatting**: Heavily formatted documents (e.g. tables, text boxes) may not yield highlights from non-paragraph content.

---

## Supported Formats

| Extension | Notes |
|---|---|
| `.pdf` | Requires a text layer. Acrobat, browser-saved, and ebook-export PDFs supported. |
| `.docx` | Standard Word documents. `.doc` (legacy) is not supported. |

---

## Project Structure

```
.
├── api/                # FastAPI backend serving UI and endpoints
├── examples/           # Ready-to-run sample PDF and DOCX files
├── frontend/           # Vanilla JS/CSS frontend interface
├── highlight_extractor/# Core Python library
│   ├── __init__.py         # Public API
│   ├── schema.py           # Shared Annotation dataclass
│   ├── dispatcher.py       # Format router
│   ├── pdf_extractor.py    # PDF extraction (PyMuPDF)
│   ├── docx_extractor.py   # DOCX extraction (python-docx)
│   ├── exporters.py        # Exporters (MD, PDF, DOCX, Anki, Notion)
│   ├── ai_organizer.py     # Gemini AI clustering (optional)
│   └── cli.py              # Command-line interface
└── tests/              # pytest suite (48 tests)
    ├── fixtures/           # Auto-generated sample PDF and DOCX fixtures
    ├── test_schema.py
    ├── test_dispatcher.py
    ├── test_pdf_extractor.py
    └── test_docx_extractor.py
```

---

## Roadmap

These are genuine known gaps tracked as open issues:

- **[#1] OCR support for scanned PDFs** — pages with no text layer are currently skipped with a warning. Adding Tesseract/pytesseract integration would allow extracting highlights from image-only pages.
- **[#2] DOCX comment threading** — threaded comment replies are not yet extracted. Only the top-level comment text and anchor text are captured.
- **[#3] Legacy `.doc` format support** — the older binary Word format is not supported. Conversion via LibreOffice headless or a dedicated parser would be needed.