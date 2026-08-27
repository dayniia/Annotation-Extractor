"""
conftest.py — Shared pytest fixtures.

Generates sample.pdf and sample.docx on first use (if not already present),
so the test suite is self-contained and requires no manual setup step.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"
SAMPLE_PDF = FIXTURES / "sample.pdf"
SAMPLE_DOCX = FIXTURES / "sample.docx"


def _ensure_fixtures() -> None:
    """Generate fixture files if they don't already exist."""
    if SAMPLE_PDF.exists() and SAMPLE_DOCX.exists():
        return
    FIXTURES.mkdir(parents=True, exist_ok=True)
    gen = FIXTURES / "generate_fixtures.py"
    import importlib.util
    import types

    spec = importlib.util.spec_from_file_location("generate_fixtures", gen)
    mod = importlib.util.module_from_spec(spec)  # type: ignore[arg-type]
    spec.loader.exec_module(mod)  # type: ignore[union-attr]
    if not SAMPLE_PDF.exists():
        mod.make_pdf()
    if not SAMPLE_DOCX.exists():
        mod.make_docx()


# Generate before any test module is collected
_ensure_fixtures()


@pytest.fixture(scope="session")
def sample_pdf() -> Path:
    return SAMPLE_PDF


@pytest.fixture(scope="session")
def sample_docx() -> Path:
    return SAMPLE_DOCX


@pytest.fixture(scope="session")
def fixtures_dir() -> Path:
    return FIXTURES
