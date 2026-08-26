"""
test_schema.py — Tests for the Highlight dataclass and JSON serialization.
"""
from __future__ import annotations

import json

import pytest

from highlight_extractor.schema import Highlight, highlights_to_json


REQUIRED_FIELDS = {"id", "source_format", "annotation_type", "location", "color", "text", "note", "timestamp", "order"}


def _make_highlight(**overrides) -> Highlight:
    defaults = dict(
        id="test-uuid-1234",
        source_format="pdf",
        annotation_type="highlight",
        location="page 1",
        color="yellow",
        text="The map is not the territory.",
        note=None,
        timestamp="2026-07-12T19:46:23Z",
        order=0,
    )
    defaults.update(overrides)
    return Highlight(**defaults)


class TestHighlightDataclass:
    def test_fields_present(self):
        h = _make_highlight()
        d = h.to_dict()
        assert REQUIRED_FIELDS == set(d.keys()), (
            f"Schema fields mismatch. Missing: {REQUIRED_FIELDS - set(d.keys())}, "
            f"Extra: {set(d.keys()) - REQUIRED_FIELDS}"
        )

    def test_to_dict_values(self):
        h = _make_highlight()
        d = h.to_dict()
        assert d["id"] == "test-uuid-1234"
        assert d["source_format"] == "pdf"
        assert d["annotation_type"] == "highlight"
        assert d["location"] == "page 1"
        assert d["color"] == "yellow"
        assert d["text"] == "The map is not the territory."
        assert d["note"] is None
        assert d["timestamp"] == "2026-07-12T19:46:23Z"
        assert d["order"] == 0

    def test_to_json_is_valid_json(self):
        h = _make_highlight()
        raw = h.to_json()
        parsed = json.loads(raw)
        assert isinstance(parsed, dict)
        assert parsed["id"] == h.id

    def test_to_json_preserves_none_as_null(self):
        h = _make_highlight(note=None, timestamp=None)
        parsed = json.loads(h.to_json())
        assert parsed["note"] is None
        assert parsed["timestamp"] is None

    def test_source_format_docx(self):
        h = _make_highlight(source_format="docx", location="paragraph 3")
        d = h.to_dict()
        assert d["source_format"] == "docx"
        assert d["location"] == "paragraph 3"

    def test_annotation_types(self):
        for atype in ("highlight", "underline", "strikeout", "note"):
            h = _make_highlight(annotation_type=atype)
            assert h.to_dict()["annotation_type"] == atype


class TestHighlightsToJson:
    def test_empty_list(self):
        result = highlights_to_json([])
        assert json.loads(result) == []

    def test_list_of_highlights(self):
        items = [_make_highlight(order=i, id=f"uuid-{i}") for i in range(3)]
        raw = highlights_to_json(items)
        parsed = json.loads(raw)
        assert len(parsed) == 3
        for i, entry in enumerate(parsed):
            assert entry["order"] == i
            assert set(entry.keys()) == REQUIRED_FIELDS

    def test_indented_output(self):
        items = [_make_highlight()]
        raw = highlights_to_json(items, indent=2)
        # Should contain newlines from indentation
        assert "\n" in raw
