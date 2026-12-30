# Host Grants: tasks

The work of [SPEC.md](./SPEC.md). Done in one session, on Rama's request.

## [x] 1. Tables, and one function that says which hosts a person may see

- **Proves:** AC-1, AC-2, AC-3, AC-4
- **Change:** `prisma/schema.prisma`, `src/lib/server/services/grant.service.ts`, `host.service.ts`, `session-ticket.service.ts`
- **Check:** `npx vitest run tests/unit/grant.test.ts`

## [x] 2. Groups, and Access on a host and a folder

- **Proves:** AC-5, AC-6
- **Change:** `src/lib/server/grant-actions.ts`, `src/app/dashboard/tenant/groups/page.tsx`, `src/components/dashboard/access/`
- **Check:** `npx vitest run tests/unit/grant.test.ts`
