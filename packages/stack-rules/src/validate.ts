import { CATALOG, getCategory, getOption, noneValue } from './catalog';
import type { CategoryId, Conflict, ConflictFix, StackSelection } from './types';
import { CATEGORY_IDS } from './types';

function optionLabel(category: CategoryId, value: string): string {
  return getOption(category, value)?.label ?? value;
}

/**
 * Finds every selected option whose requirements are not met, or that is unknown/unavailable.
 * Each conflict offers fixes the UI can apply with one click.
 */
export function findConflicts(selection: StackSelection): Conflict[] {
  const conflicts: Conflict[] = [];

  for (const id of CATEGORY_IDS) {
    const value = selection[id];
    const category = getCategory(id);
    const option = getOption(id, value);

    if (!option) {
      conflicts.push({
        category: id,
        message: `${category.label}: "${value}" is not a known option.`,
        fixes: [{ label: `Use ${category.options[0]!.label}`, changes: { [id]: category.options[0]!.value } }],
      });
      continue;
    }
    if (!option.available) {
      const firstAvailable = category.options.find((o) => o.available);
      conflicts.push({
        category: id,
        message: `${category.label}: ${option.label} is not available yet.`,
        fixes: firstAvailable ? [{ label: `Use ${firstAvailable.label}`, changes: { [id]: firstAvailable.value } }] : [],
      });
      continue;
    }

    for (const [reqId, allowed] of Object.entries(option.requires ?? {}) as [CategoryId, readonly string[]][]) {
      if (allowed.includes(selection[reqId])) continue;

      const reqCategory = getCategory(reqId);
      const fixes: ConflictFix[] = [];
      const firstAllowed = allowed.find((v) => getOption(reqId, v)?.available);
      if (firstAllowed) {
        fixes.push({
          label: `Change ${reqCategory.label} to ${optionLabel(reqId, firstAllowed)}`,
          changes: { [reqId]: firstAllowed },
        });
      }
      const none = noneValue(id);
      if (none && none !== value) {
        fixes.push({ label: `Set ${category.label} to ${optionLabel(id, none)}`, changes: { [id]: none } });
      }
      const allowedLabels = allowed.map((v) => optionLabel(reqId, v)).join(' or ');
      conflicts.push({
        category: id,
        message: `${category.label} "${option.label}" needs ${reqCategory.label}: ${allowedLabels}.`,
        fixes,
      });
    }
  }
  return conflicts;
}

export function applyFix(selection: StackSelection, fix: ConflictFix): StackSelection {
  return { ...selection, ...fix.changes } as StackSelection;
}

/**
 * Repeatedly applies the first fix of the first conflict until the selection is valid.
 * Used as a safety net; the UI lets the user choose fixes explicitly.
 */
export function autoResolve(selection: StackSelection, maxSteps = 50): StackSelection {
  let current = { ...selection };
  for (let i = 0; i < maxSteps; i++) {
    const [first] = findConflicts(current);
    if (!first) return current;
    const fix = first.fixes[0];
    if (!fix) throw new Error(`Cannot resolve conflict automatically: ${first.message}`);
    current = applyFix(current, fix);
  }
  throw new Error('Could not resolve stack conflicts.');
}

/** True when the selection has every category with a known value (shape check for API input). */
export function isCompleteSelection(value: unknown): value is StackSelection {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return CATALOG.every((c) => typeof record[c.id] === 'string');
}
