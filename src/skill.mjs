import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, '..', 'skills', 'secret-guard', 'SKILL.md');

export const SKILL_TARGETS = {
  claude: '.claude/skills/secret-guard/SKILL.md',
  cursor: '.cursor/skills/secret-guard/SKILL.md',
  agents: '.agents/skills/secret-guard/SKILL.md',
};

/** Plan (and with yes:true, write) the agent skill into a project. Never overwrites without force. */
export function installSkill(dir, { targets = 'all', yes = false, force = false } = {}) {
  const pick = targets === 'all' ? Object.keys(SKILL_TARGETS) : String(targets).split(',').map((t) => t.trim()).filter(Boolean);
  for (const t of pick) if (!SKILL_TARGETS[t]) throw new Error(`Unknown target "${t}". Use: ${Object.keys(SKILL_TARGETS).join(', ')} or all`);
  const body = readFileSync(SKILL, 'utf8');
  return pick.map((t) => {
    const path = join(resolve(dir), SKILL_TARGETS[t]);
    const exists = existsSync(path);
    if (!yes) return { target: t, path, exists, written: false };
    if (exists && !force) return { target: t, path, exists, written: false, skipped: 'exists (use --force to overwrite)' };
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
    return { target: t, path, exists, written: true };
  });
}
