# Changelog

All notable changes to pi-gemini-auth. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [semver](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-03

### Added

- Update notice: every command ends with a line when a newer pi-gemini-auth is on npm, and the rotator logs it while it runs. npm is asked at most once a day. Turn it off with `PI_GEMINI_AUTH_NO_UPDATE_CHECK=1` ([#1](https://github.com/fzn0x/pi-gemini-auth/issues/1)).
- `setup` and `status` warn when the running rotator is older than the installed CLI, and name the restart commands.
- Releases run from a version tag: tests, the GitHub release and a staged npm publish with provenance.
- A weekly job opens a pull request when Google ships a newer Antigravity IDE than the version our request headers claim.

## [0.0.1] - 2026-11-10

First release.

- A local rotator for the Pi coding agent: your Google Antigravity accounts behind one OpenAI-compatible endpoint on `127.0.0.1:51300`. When an account hits its quota, the request moves to the next one.
- Sticky or round-robin rotation, with per-model cooldowns taken from Google's reset times.
- Live model list from Google with real context and output limits.
- Gemini thought signatures and Claude signed thinking survive multi-step tool calls.
- Background mode (`start --detach`, `stop`) and a quota view (`accounts --check`).
- No runtime dependencies, Node 20+.

[Unreleased]: https://github.com/fzn0x/pi-gemini-auth/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/fzn0x/pi-gemini-auth/compare/v0.0.1...v0.1.0
[0.0.1]: https://github.com/fzn0x/pi-gemini-auth/releases/tag/v0.0.1
