@AGENTS.md

# PayCoach — cómo se trabaja en este repo

Demo de cobro y recordatorios para entrenadores personales en Costa Rica.
Especificación y decisiones: `docs/DEMO_SPEC.md`.

## Flujo de tres agentes

| Rol | Modelo | Qué hace |
|---|---|---|
| Decisiones (sesión principal) | Opus | Alcance, arquitectura, contratos (`src/lib/domain/types.ts`, `src/lib/payments/types.ts`, firmas de `src/lib/services.ts`), reparto de tareas, revisión final y commits |
| `coder` (`.claude/agents/coder.md`) | Sonnet | Escribe todo el código. Toca solo los archivos asignados |
| `verifier` (`.claude/agents/verifier.md`) | Haiku | Corre typecheck, lint, unitarias, build y e2e; reporta fallas. No edita código de la app |

Ciclo: decisiones → `coder` (en paralelo cuando los archivos no se cruzan) → `verifier` →
decisiones prioriza las fallas → `coder` corrige → `verifier` vuelve a verificar.

## Comandos

- `npm run dev` — servidor de desarrollo
- `npm run typecheck` / `npm run lint` / `npm test` — chequeos
- `npm run build` — sitio estático en `out/` (`BASE_PATH=/PayCoach` para GitHub Pages)
- `npm run e2e` — pruebas de punta a punta en tamaño de teléfono (Playwright, `BASE_URL` del sitio estático servido)

## Reglas

- La UI importa de `src/lib` solo `services`, `domain/types` y `format`.
- Todo dato de entrenador se filtra por `trainerId` (simula RLS de Supabase).
- Nunca guardar datos de tarjeta. Pasarela y WhatsApp simulados; datos en `localStorage`.
- Sin servidor: nada de route handlers, server actions, `cookies()` ni `headers()` (export estático).
