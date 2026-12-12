# Contributing to ZooPass

How the team works on this repository: branches, commits, code style and the checks to run before a pull request.

## Branches

- `main` is always deployable. Nobody pushes to it directly; changes arrive through pull requests.
- Branch from `main` and name the branch after its purpose:
  - `feature/<short-name>` for new features, e.g. `feature/vnpay`, `feature/check-in`;
  - `fix/<short-name>` for bug fixes, e.g. `fix/cash-balance`;
  - `chore/<short-name>` for tooling, deployment or documentation.
- Keep a branch to one topic. Rebase on or merge `main` before opening the pull request.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): message`.

| Type | When |
|---|---|
| `feat` | a new feature |
| `fix` | a bug fix |
| `refactor` | a code change that adds no feature and fixes no bug |
| `test` | tests only |
| `docs` | documentation only |
| `chore` | build, deployment, dependencies |

Examples from this repository:

```
feat(order): expire unpaid orders after the payment deadline
fix(seed): read seed-data.sql as UTF-8 in psql on Windows
chore(deploy): Vercel forwards /api and Swagger to the Render backend
```

Rules:

- Write the message in English, in the imperative mood, without a trailing period.
- Keep each commit to one logical change. Group the small fixes of one change into one commit rather than many tiny ones.
- Never commit secrets: `.env` is ignored. Add new variables to `.env.example` with an empty or dummy value.

## Pull requests

1. Describe what changed and how it was tested.
2. Make sure the checks below pass.
3. At least one other member reviews and approves before merging.
4. Merge with a merge commit, then delete the branch.

## Backend (Java, Spring Boot)

**Layout.** Packages are organised by feature, not by layer: `com.zoopass.<feature>` holds that feature's
controller, service, repository, entities, and a `dto` sub-package. Shared code lives in `common`,
`config` and `security`.

| Layer | Responsibility |
|---|---|
| `*Controller` | HTTP only: maps requests to DTOs, checks roles with `@PreAuthorize`, returns DTOs |
| `*Service` | business rules and transactions (`@Transactional`) |
| `*Repository` | Spring Data JPA; queries are derived or use JPQL with parameters, never string concatenation |
| `dto` | request and response records; entities never leave the service layer |

**Style.**

- Java 21, 4-space indentation, lines up to 120 characters.
- `camelCase` for methods and fields, `PascalCase` for classes, `UPPER_SNAKE_CASE` for constants.
- Validate every request DTO with Jakarta Bean Validation (`@NotBlank`, `@Size`, `@Email`...); put cross-field and
  database-state rules in the service.
- Throw the exceptions from `common.exception` (for example `ResourceNotFoundException`, `BusinessRuleException`); the
  `GlobalExceptionHandler` turns them into the standard error response. Do not build error JSON in controllers.
- Write Javadoc for public service methods and comments for non-obvious logic. No commented-out code and no `TODO`s
  in `main`.

**Database changes.** Add a new Flyway migration `V<n>__description.sql` in
`backend/src/main/resources/db/migration`. Never edit a migration that is already on `main`. Then regenerate
`database/schema.sql` (see [database/README.md](../database/README.md)). Every foreign key needs an index:
`SchemaMigrationTest` fails otherwise.

**Tests.** Add or update tests in `backend/src/test` for each change. Run them with:

```bash
cd backend
mvn test
```

## Frontend (React, TypeScript)

**Layout.**

| Folder | Content |
|---|---|
| `src/api` | one file per backend area; all HTTP calls go through `client.ts` (base URL, token, refresh) |
| `src/pages` | one component per route; admin pages in `pages/admin` |
| `src/components` | reusable components grouped by area (`ui`, `layout`, `order`, `staff`, `auth`) |
| `src/context` | app-wide state (`AuthContext`, `CartContext`) |
| `src/hooks` | reusable hooks such as `useDebounce` |
| `src/types` | TypeScript types shared with the API |

**Style.**

- TypeScript (no unused locals or parameters), function components and hooks, 2-space indentation.
- `PascalCase` for components and their files, `camelCase` for functions, variables and hooks (`useSomething`).
- Forms use `react-hook-form` with a `zod` schema, so validation messages are defined in one place.
- Style with Tailwind classes and the `zoo-*` theme colours from `tailwind.config.js`; avoid inline styles.
- Every page that loads data shows a loading state, an empty state and an error message.

**Checks.**

```bash
cd frontend
npm run lint
npm run build
```

`npm run build` also runs the TypeScript compiler, so it catches type errors.

## Before opening a pull request

- [ ] `mvn test` passes (backend changes)
- [ ] `npm run lint` and `npm run build` pass (frontend changes)
- [ ] New environment variables are in `.env.example` and the README
- [ ] New endpoints appear in Swagger and in [docs/API.md](API.md)
- [ ] No secrets, `console.log` debugging or commented-out code
