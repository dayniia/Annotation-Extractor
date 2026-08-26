"""
test_pdf_extractor.py — Tests for the PDF highlight extractor.
"""
from __future__ import annotations

import io
import warnings
from pathlib import Path

import pytest

from highlight_extractor.pdf_extractor import extract
from highlight_extractor.schema import Highlight


class TestPdfExtractorBasic:
    def test_returns_list(self, sample_pdf):
        result = extract(sample_pdf)
        assert isinstance(result, list)

    def test_finds_at_least_one_highlight(self, sample_pdf):
        result = extract(sample_pdf)
        assert len(result) >= 1, "Expected at least one annotation in sample.pdf"

    def test_all_items_are_highlights(self, sample_pdf):
        result = extract(sample_pdf)
        for item in result:
            assert isinstance(item, Highlight)

    def test_source_format_is_pdf(self, sample_pdf):
        result = extract(sample_pdf)
        for h in result:
            assert h.source_format == "pdf"

    def test_location_format(self, sample_pdf):
        """Location should be 'page N' with N a positive integer."""
        result = extract(sample_pdf)
        for h in result:
            assert h.location.startswith("page "), f"Unexpected location: {h.location!r}"
            page_num = int(h.location.split()[-1])
            assert page_num >= 1

    def test_ids_are_unique(self, sample_pdf):
        result = extract(sample_pdf)
        ids = [h.id for h in result]
        assert len(ids) == len(set(ids)), "Highlight IDs must be unique"

    def test_order_is_sequential(self, sample_pdf):
        result = extract(sample_pdf)
        for i, h in enumerate(result):
            assert h.order == i


class TestPdfExtractorAnnotationTypes:
    def test_highlight_type_present(self, sample_pdf):
        result = extract(sample_pdf)
        types = {h.annotation_type for h in result}
        assert "highlight" in types

    def test_annotation_types_are_valid(self, sample_pdf):
        valid = {"highlight", "underline", "strikeout", "note"}
        result = extract(sample_pdf)
        for h in result:
            assert h.annotation_type in valid, f"Unknown annotation type: {h.annotation_type!r}"

    def test_colors_are_canonical_strings(self, sample_pdf):
        result = extract(sample_pdf)
        for h in result:
            assert isinstance(h.color, str)
            assert h.color  # non-empty


class TestPdfExtractorColors:
    def test_yellow_highlight_detected(self, sample_pdf):
        result = extract(sample_pdf)
        colors = {h.color for h in result}
        assert "yellow" in colors, f"Yellow highlight not detected. Colors found: {colors}"

    def test_green_highlight_detected(self, sample_pdf):
        result = extract(sample_pdf)
        colors = {h.color for h in result}
        assert "green" in colors, f"Green highlight not detected. Colors found: {colors}"


class TestPdfExtractorScannedPage:
    def test_scanned_page_does_not_crash(self, sample_pdf, capsys):
        """Page 2 in sample.pdf has no text layer — should not raise, should warn."""
        result = extract(sample_pdf)
        captured = capsys.readouterr()
        # Should still return results from page 1
        assert isinstance(result, list)

    def test_scanned_page_triggers_warning(self, sample_pdf, capsys):
        """Extractor should print a warning about the scanned page to stdout."""
        extract(sample_pdf)
        captured = capsys.readouterr()
        # Warning goes to stdout (the extractor uses print())
        assert "WARNING" in captured.out or "scanned" in captured.out.lower(), (
            f"Expected a scanned-page warning. stdout was:\n{captured.out}"
        )


class TestPdfExtractorErrors:
    def test_file_not_found_raises(self, tmp_path):
        with pytest.raises(FileNotFoundError):
            extract(tmp_path / "nonexistent.pdf")

    def test_wrong_extension_raises(self, tmp_path):
        fake = tmp_path / "doc.docx"
        fake.write_text("not a pdf")
        with pytest.raises(ValueError, match=r"Expected a .pdf file"):
            extract(fake)
