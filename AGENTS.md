# Project instructions

## README

- Please always keep the README.md and its associated docs/*.md files up-to-date.
- Keep the README.md itself short and concise.
- Don't just add more information, also remove outdated, unnecessary or too obvious information.

## Tests

Always fix failing tests (if you see them), including intermittent and pre-existing failures. 
Verify each fix by rerunning the affected tests.

## Code Style

1. Always write human-readable and easy to understand code.
2. Do not add comments inside a method, unless you're doing something that must be explained. Otherwise, if a comment 
   would be needed, then create another method.
3. Use longer variable names rather than abbreviations, e.g., "transaction" instead of "tx".

## Skills

- Skills are located in `.agents/skills/`.
- Always update them if they become outdated. 
- Don't just add more instructions, also remove outdated, unnecessary or too obvious instructions.
- Create new skills, if they make future development easier.

## Feature development

Feature specifications are located in `.agents/specs/`. They are only written for complex features, simple features may just be prompted.
Whenever it can speed up development, delegate tasks to subagents, as long as they don't get in each other's way.

When implementing a feature:
1. Read the corresponding `spec.md`.
2. Inspect the relevant existing code.
3. Follow established architectural conventions.
4. Implement all functional requirements.
5. Add or update automated tests.
6. Verify the acceptance criteria.

For complex features:
- Create a `plan.md` beside the specification.
- Break implementation into small, verifiable steps.
- Update the plan as implementation progresses.

Do not silently change requirements.
Report ambiguities or conflicts before making
significant design decisions.
