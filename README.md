# EazN — Intelligent Virtual Assistant & Enterprise Automation Platform

**Easing into daily operations.**

EazN is an in-development AI-powered productivity platform designed to help individuals and organisations coordinate email, scheduling, tasks and documents through a secure, user-friendly interface.

> **Project status:** Foundation scaffolding only. This repository does not yet contain a deployed assistant or connected production integrations.

## Architecture

- **n8n:** workflow orchestration, application connectors and human approval steps
- **Gemini API:** natural-language interpretation and task planning
- **Supabase:** user identity, organisation-scoped data, audit history and memory
- **WeWeb:** branded web interface
- **Python / FastAPI:** authenticated backend API and custom business logic

Read [architecture](docs/ARCHITECTURE.md) and [roadmap](docs/ROADMAP.md) for implementation decisions and acceptance criteria.

## Repository layout

```text
docs/               Architecture and delivery roadmap
prompts/            AI system message and behavioural guardrails
.github/workflows/  Repository safety checks
.env.example        Environment variable names (no credentials)
```

As development progresses, the repository will contain separate backend, frontend, workflow, database and test modules.

## Development workflow

1. Develop on a feature branch.
2. Test changes using synthetic data and local/private test credentials.
3. Open a pull request for review.
4. Merge to `main` only after owner approval.
5. Never commit credentials, private client data or production logs.

## Security

Never put real credentials in Git. Copy `.env.example` to a local `.env` file and populate it privately; production deployments should use a secure secrets manager. Models may propose actions but never authorise them: the API must verify permissions and require approval for sensitive operations.

## Project ownership

Developed for the EazN project. Licensing is not yet specified; public visibility does not imply an open-source licence.
