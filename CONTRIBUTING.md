# Contributing to Annotation Extractor

Thanks for your interest! Here's how to get set up and submit a change.

## Dev setup

```bash
git clone https://github.com/dayniia/Annotation-Extractor.git
cd Annotation-Extractor

# Install with dev extras (pytest + ruff)
pip install -e ".[dev]"

# Optional: install AI extras
pip install -e ".[ai]"
```

## Running tests

```bash
pytest tests/ -v
```

The first run auto-generates fixture files under `tests/fixtures/`. All 48 tests should pass.

## Linting

```bash
ruff check . --select=E,F --ignore=E501,E402,F401
```

## Submitting a PR

1. Create a branch: `git checkout -b feat/your-feature`
2. Make your changes with focused, incremental commits
3. Confirm `pytest tests/ -v` still passes
4. Push and open a pull request against `main`

Please keep each PR to one logical change. The CI workflow runs automatically on every push.
