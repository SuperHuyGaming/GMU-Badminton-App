# Agent notes for GMU Badminton

Instructions for AI coding agents (Claude Code, agy/Gemini) working in this repo.

## Rules

- Branch off `develop`; pull requests target `develop`. Releases go only through a `develop` → `main` PR when the owner asks. Never push to `main`.
- No AI attribution in commits or pull requests.
- Lint must pass with `--max-warnings 0` in `client/` and `server/`.
- Secrets live in Render/Heroku settings and are pasted by the owner. Never commit or handle them.
- Phone screens follow `docs/MOBILE_UI.md`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for SuperHuyGaming/GMU-Badminton-App (`gh` CLI). See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created when needed. See `docs/agents/domain.md`.
