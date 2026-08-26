"""
test_docx_extractor.py — Tests for the DOCX highlight extractor.
"""
from __future__ import annotations

import pytest

from highlight_extractor.docx_extractor import extract
from highlight_extractor.schema import Highlight


class TestDocxExtractorBasic:
    def test_returns_list(self, sample_docx):
        result = extract(sample_docx)
        assert isinstance(result, list)

    def test_finds_at_least_one_highlight(self, sample_docx):
        result = extract(sample_docx)
        assert len(result) >= 1, "Expected at least one highlight in sample.docx"

    def test_all_items_are_highlights(self, sample_docx):
        result = extract(sample_docx)
        for item in result:
            assert isinstance(item, Highlight)

    def test_source_format_is_docx(self, sample_docx):
        result = extract(sample_docx)
        for h in result:
            assert h.source_format == "docx"

    def test_location_format(self, sample_docx):
        """Location should start with 'paragraph N'."""
        result = extract(sample_docx)
        for h in result:
            assert h.location.startswith("paragraph "), f"Unexpected location: {h.location!r}"

    def test_ids_are_unique(self, sample_docx):
        result = extract(sample_docx)
        ids = [h.id for h in result]
        assert len(ids) == len(set(ids))


class TestDocxExtractorRunMerging:
    def test_adjacent_same_color_runs_are_merged(self, sample_docx):
        """
        sample.docx has two adjacent green runs in para 2:
          run2a = "All models are wrong,"   (GREEN)
          run2b = " but some are useful."   (GREEN)
        They must appear as ONE annotation, not two.
        """
        result = extract(sample_docx)
        green_highlights = [h for h in result if h.color == "green"]

        # Find the merged one — it should contain both fragments
        merged = [
            h for h in green_highlights
            if "All models are wrong" in h.text and "but some are useful" in h.text
        ]
        assert len(merged) >= 1, (
            f"Adjacent same-color runs were NOT merged. Green highlights found:\n"
            + "\n".join(f"  {h.text!r}" for h in green_highlights)
        )

    def test_different_color_runs_in_same_paragraph_are_separate(self, sample_docx):
        """
        Para 4 has 'Strong opinions,' (green) and ' weakly held.' (pink) — must be two annotations.
        """
        result = extract(sample_docx)
        # At least one green and one pink must exist
        has_green = any(h.color == "green" for h in result)
        has_pink = any(h.color == "pink" for h in result)
        assert has_green and has_pink


class TestDocxExtractorColors:
    def test_yellow_detected(self, sample_docx):
        result = extract(sample_docx)
        colors = {h.color for h in result}
        assert "yellow" in colors, f"Yellow not detected. Colors: {colors}"

    def test_turquoise_detected(self, sample_docx):
        result = extract(sample_docx)
        colors = {h.color for h in result}
        assert "turquoise" in colors, f"Turquoise not detected. Colors: {colors}"

    def test_annotation_type_is_highlight(self, sample_docx):
        result = extract(sample_docx)
        # All fixture items are highlights (no formatting=True was passed)
        for h in result:
            assert h.annotation_type == "highlight"

    def test_no_plain_text_extracted(self, sample_docx):
        """Para 5 has no highlight — must NOT appear in output."""
        result = extract(sample_docx)
        plain_texts = [h for h in result if "regular text with no annotations" in h.text]
        assert len(plain_texts) == 0, "Plain (non-highlighted) text was incorrectly extracted"


class TestDocxExtractorErrors:
    def test_file_not_found_raises(self, tmp_path):
        with pytest.raises(FileNotFoundError):
            extract(tmp_path / "missing.docx")

    def test_wrong_extension_raises(self, tmp_path):
        fake = tmp_path / "file.pdf"
        fake.write_text("not a docx")
        with pytest.raises(ValueError, match=r"Expected a .docx file"):
            extract(fake)
