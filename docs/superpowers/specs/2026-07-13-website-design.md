# Render Tasks Website Design

## Summary

Build a small, static website that helps Render Workflow users understand, evaluate, and adopt Render Tasks. The site uses Astro, Starlight, and Tailwind CSS. It combines a custom landing page with generated task reference pages and focused project documentation.

The first release prioritizes users looking for reusable workflow tasks. Architecture and contribution material remain easy to find, but they don't dominate the primary journey.

## Goals

The first release should enable a visitor to:

- Understand why Render Tasks differs from a regular npm helper library
- Find a relevant task pack or example
- Install a pack and compose a first workflow
- Understand the package contract and project status
- Find the contribution guide and architectural decisions

The site should remain basic, fast, and easy to maintain in the existing monorepo.

## Non-goals

The first release does not include:

- Accounts, authentication, or personalization
- A database, CMS, or server-rendered application
- Interactive workflow execution
- Package publishing or installation from an unpublished registry
- A complete replacement for Render Workflows documentation
- A custom documentation framework

## Technology

Add `website/` as a pnpm workspace with:

- Astro 7 for static generation and custom pages
- Starlight 0.41 for documentation navigation, search, Markdown, and accessible page structure
- Tailwind CSS 4 for custom components and theme tokens
- `@astrojs/starlight-tailwind` for supported Tailwind and Starlight integration

Use current compatible releases when implementation starts. The site produces static assets and deploys as a Render Static Site.

Next.js is not a good fit for this release. The site is content-driven and doesn't require React Server Components, runtime APIs, or application state. Pure Astro would work, but it would require rebuilding documentation navigation, search, and reference-page conventions that Starlight already provides.

### Node.js baseline

Astro 7 requires Node.js 22.12 or later. Raise the repository baseline from Node.js 20.18.1 to Node.js 22.12 as part of this work. This keeps the monorepo on one supported runtime instead of creating a website-only exception. Record the baseline change in a new ADR that supersedes ADR-0019, and update repository configuration and contributor documentation consistently.

## Information architecture

The site includes these primary routes:

- `/`: Custom landing page
- `/quickstart`: Installation and first composition
- `/tasks`: Searchable task-pack catalog
- `/tasks/[package]`: Generated package and task reference
- `/examples`: Workflow recipes
- `/principles`: Human-readable package contract
- `/decisions`: Architectural decision records
- `/contributing`: Task-pack contribution guide
- `/status`: POC scope, SDK caveats, and verification coverage

The primary navigation contains Tasks, Examples, Principles, and Contributing. The landing page and every reference page include a direct quickstart path.

## Landing page

The landing page has six sections:

1. A short value proposition: install durable task packs and assemble a workflow with a handful of `await` calls.
2. A compact issue-triage composition example.
3. An explanation of durable child runs, retries, and dashboard lineage.
4. Featured task packs.
5. Featured workflow examples.
6. A quickstart call to action.

The page should state that Render Tasks is a proof of concept and that Render Workflows is in beta. It should not imply that every planned package is published or E2E verified.

## Task catalog and reference

A build-time generator creates the catalog from repository source rather than maintaining a second handwritten inventory.

The generator scans package workspaces and extracts:

- Package name, version, description, and repository metadata from `package.json`
- Public task exports from `src/index.ts`
- Registered task names from `task({ name: ... })` declarations
- Exported input and output types through the TypeScript compiler API
- Source and README links

The first release does not infer prose descriptions, environment contracts, or retry explanations from arbitrary source text. Package READMEs remain canonical for those details and appear as links from generated reference pages. A later release can introduce a validated package documentation manifest if richer structured reference becomes necessary.

Generation fails the build when it finds duplicate registered task names, an exported task without a registration name, or a package that can't be parsed. This prevents the public catalog from silently drifting from the code.

Catalog filtering runs in the browser over a small generated JSON payload. It supports package name, task name, vendor, and capability terms. The unfiltered catalog remains useful without JavaScript.

## Documentation sources

Reuse and adapt existing repository content:

- Root `README.md` for positioning, quickstart material, and the composition proof
- Package READMEs for package-specific usage and environment contracts
- Example READMEs for workflow recipes
- `AGENTS.md` and `docs/build-a-task-pack.md` for contribution guidance
- `docs/adr/` for architectural decisions
- `docs/verification-tracker.md` for project status

Do not expose internal planning documents under `docs/superpowers/` as public site content.

Content copied into website pages should be edited for one audience and one purpose. The build should not mirror every repository Markdown file automatically.

## Visual design

Use a restrained documentation aesthetic:

- A neutral background and text palette
- One Render-inspired accent color
- Strong type hierarchy and generous whitespace
- Thin borders and limited shadows
- Compact cards for packs and examples
- Minimal animation
- Light and dark themes

Tailwind theme tokens should drive both custom Astro pages and Starlight overrides. Avoid a component library in the first release. Small Astro components are sufficient for cards, badges, filters, and code examples.

## Accessibility and responsive behavior

Preserve Starlight's accessible navigation and search behavior. Custom pages must support:

- Keyboard navigation
- Visible focus states
- Semantic landmarks and heading order
- Sufficient color contrast
- Reduced-motion preferences
- Narrow mobile layouts without horizontal page scrolling

Catalog controls need associated labels, and filtering results need a screen-reader status update.

## Build and deployment

The repository build flow should:

1. Generate catalog data.
2. Build the Astro site.
3. Validate internal links.
4. Emit static assets.

Add the website to the pnpm workspace without coupling package builds to a running site. Deploy the output as a Render Static Site. A dedicated Blueprint addition can follow after the site builds locally and the deployment settings are known.

## Error handling

The generated site should fail at build time for malformed source metadata, duplicate task names, broken internal links, or invalid content frontmatter.

At runtime:

- An empty catalog search shows a clear no-results state.
- Catalog filtering works entirely on local generated data.
- Missing routes use a branded Starlight 404 page.
- No core documentation path depends on a network request.

## Testing

Verification includes:

- Unit tests for catalog extraction and validation
- A production Astro build
- Internal-link validation
- Accessibility checks for the landing page, catalog, and one reference page
- Responsive smoke checks at mobile and desktop widths
- A no-JavaScript check for the landing page and unfiltered catalog

The implementation is complete when the site builds from a clean checkout and the generated catalog matches the exported task registrations.

## Initial scope

The first implementation should deliver:

- Node.js 22.12 repository baseline and superseding ADR
- Website workspace and shared theme
- Landing page
- Quickstart
- Generated catalog and package reference pages
- Examples index
- Principles page
- Contribution page
- ADR index
- Status page
- Static-site build and verification commands

Further visual polish, screenshots, advanced catalog facets, and richer generated API documentation belong in later iterations.
