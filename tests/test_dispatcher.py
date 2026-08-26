"""
test_dispatcher.py — Tests for the format-aware dispatcher.
"""
from __future__ import annotations

import pytest

from highlight_extractor.dispatcher import extract, supported_extensions


class TestSupportedExtensions:
    def test_returns_list(self):
        exts = supported_extensions()
        assert isinstance(exts, list)

    def test_contains_pdf_and_docx(self):
        exts = supported_extensions()
        assert ".pdf" in exts
        assert ".docx" in exts


class TestDispatcherRouting:
    def test_pdf_routes_to_pdf_extractor(self, sample_pdf):
        results = extract(sample_pdf)
        # All results must come from the PDF extractor
        assert all(h.source_format == "pdf" for h in results)

    def test_docx_routes_to_docx_extractor(self, sample_docx):
        results = extract(sample_docx)
        assert all(h.source_format == "docx" for h in results)

    def test_pdf_returns_list_of_highlights(self, sample_pdf):
        results = extract(sample_pdf)
        assert isinstance(results, list)
        assert len(results) >= 1

    def test_docx_returns_list_of_highlights(self, sample_docx):
        results = extract(sample_docx)
        assert isinstance(results, list)
        assert len(results) >= 1


class TestDispatcherErrors:
    def test_unsupported_format_raises_value_error(self, tmp_path):
        # Create a dummy .doc file (legacy Word — not supported)
        fake_doc = tmp_path / "notes.doc"
        fake_doc.write_text("dummy content")
        with pytest.raises(ValueError, match=r"Unsupported file format"):
            extract(fake_doc)

    def test_unsupported_format_message_mentions_extension(self, tmp_path):
        fake = tmp_path / "report.txt"
        fake.write_text("text file")
        with pytest.raises(ValueError) as exc_info:
            extract(fake)
        assert ".txt" in str(exc_info.value)

    def test_unsupported_format_message_lists_supported(self, tmp_path):
        fake = tmp_path / "file.xlsx"
        fake.write_text("xlsx")
        with pytest.raises(ValueError) as exc_info:
            extract(fake)
        msg = str(exc_info.value)
        # Should tell the user what IS supported
        assert ".pdf" in msg or ".docx" in msg
