"""
generate_fixtures.py — Creates sample.pdf and sample.docx test fixtures.

Run once during development:
    python tests/fixtures/generate_fixtures.py

Both files are committed to the repo under tests/fixtures/.
"""
import os
from pathlib import Path

OUT = Path(__file__).parent

# ---------------------------------------------------------------------------
# Generate sample.pdf
# ---------------------------------------------------------------------------
def make_pdf():
    import fitz  # PyMuPDF

    doc = fitz.open()

    # ── Page 1: text layer + colored highlight annotations ──────────────────
    page1 = doc.new_page(width=595, height=842)  # A4

    # Insert body text
    page1.insert_text(
        (72, 120),
        "The map is not the territory.\n\n"
        "All models are wrong, but some are useful.\n\n"
        "We see the world not as it is, but as we are.",
        fontsize=12,
        color=(0, 0, 0),
    )

    # Yellow highlight on "The map is not the territory."
    yellow_rect = fitz.Rect(72, 108, 360, 128)
    annot = page1.add_highlight_annot(yellow_rect)
    annot.set_colors(stroke=(1.0, 1.0, 0.0))   # yellow
    annot.update()

    # Green highlight on "All models are wrong, but some are useful."
    green_rect = fitz.Rect(72, 148, 415, 168)
    annot2 = page1.add_highlight_annot(green_rect)
    annot2.set_colors(stroke=(0.49, 0.937, 0.4))  # soft green
    annot2.update()

    # Pink highlight on "We see the world not as it is, but as we are."
    pink_rect = fitz.Rect(72, 190, 435, 210)
    annot3 = page1.add_highlight_annot(pink_rect)
    annot3.set_colors(stroke=(1.0, 0.714, 0.757))  # light pink
    annot3.update()

    # Underline annotation
    under_rect = fitz.Rect(72, 148, 250, 168)
    annot4 = page1.add_underline_annot(under_rect)
    annot4.set_colors(stroke=(0, 0, 0))
    annot4.update()

    # ── Page 2: image-only (scanned simulation) ─────────────────────────────
    # We insert NO text — just a white rectangle to simulate a blank scanned page
    page2 = doc.new_page(width=595, height=842)
    page2.draw_rect(fitz.Rect(0, 0, 595, 842), color=(1, 1, 1), fill=(1, 1, 1))
    # No text inserted → no text layer → pdf_extractor skips with warning

    out_path = OUT / "sample.pdf"
    doc.save(str(out_path))
    doc.close()
    print(f"  OK  {out_path}")


# ---------------------------------------------------------------------------
# Generate sample.docx
# ---------------------------------------------------------------------------
def make_docx():
    from docx import Document
    from docx.enum.text import WD_COLOR_INDEX
    from docx.shared import Pt

    doc = Document()

    # ── Heading ─────────────────────────────────────────────────────────────
    h = doc.add_heading("Chapter 1: Mental Models", level=1)

    # ── Para 1: single yellow highlight ─────────────────────────────────────
    p1 = doc.add_paragraph()
    run1 = p1.add_run("The map is not the territory.")
    run1.font.highlight_color = WD_COLOR_INDEX.YELLOW

    # ── Para 2: two adjacent same-color runs → must merge into one annotation
    p2 = doc.add_paragraph()
    run2a = p2.add_run("All models are wrong,")
    run2a.font.highlight_color = WD_COLOR_INDEX.GREEN
    run2b = p2.add_run(" but some are useful.")
    run2b.font.highlight_color = WD_COLOR_INDEX.GREEN  # same color — should merge

    # -- Para 3: turquoise highlight (different color) ─────────────────────
    p3 = doc.add_paragraph()
    run3 = p3.add_run("First principles thinking: break problems down to fundamentals.")
    run3.font.highlight_color = WD_COLOR_INDEX.TURQUOISE

    # ── Para 4: mixed — green + pink in same paragraph ─────────────────────
    p4 = doc.add_paragraph()
    run4a = p4.add_run("Strong opinions,")
    run4a.font.highlight_color = WD_COLOR_INDEX.GREEN
    run4b = p4.add_run(" weakly held.")
    run4b.font.highlight_color = WD_COLOR_INDEX.PINK

    # ── Para 5: plain text (no highlight — should NOT appear in output) ─────
    doc.add_paragraph("This is regular text with no annotations.")

    out_path = OUT / "sample.docx"
    doc.save(str(out_path))
    print(f"  OK  {out_path}")


if __name__ == "__main__":
    print("Generating fixtures...")
    make_pdf()
    make_docx()
    print("Done.")
