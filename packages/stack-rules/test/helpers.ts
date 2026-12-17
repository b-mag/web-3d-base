import { QUESTIONS, visibleQuestions } from '../src/questions';
import type { AnswerMap } from '../src/types';

/**
 * Enumerates every reachable combination of answers by walking the question tree
 * (only selectable options, only visible questions).
 */
export function allAnswerPaths(): AnswerMap[] {
  const results: AnswerMap[] = [];
  const walk = (answers: AnswerMap, index: number) => {
    if (index >= QUESTIONS.length) {
      results.push(answers);
      return;
    }
    const q = QUESTIONS[index]!;
    const visible = visibleQuestions(answers).some((v) => v.id === q.id);
    if (!visible) {
      walk(answers, index + 1);
      return;
    }
    for (const opt of q.options) {
      if (opt.available === false) continue;
      walk({ ...answers, [q.id]: opt.value }, index + 1);
    }
  };
  walk({}, 0);
  return results;
}
