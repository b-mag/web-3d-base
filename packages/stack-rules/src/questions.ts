import type { AnswerMap, Question, QuestionId } from './types';

const has3d = (a: AnswerMap) => a.visualization !== 'none';

/** True when any answer means the generated project needs a backend server. */
export function needsBackend(a: AnswerMap): boolean {
  return (
    a.users === 'multi-user-separate' ||
    a.users === 'multi-user-live' ||
    a.persistence === 'server' ||
    (a.externalData !== undefined && a.externalData !== 'none') ||
    (has3d(a) && a.modelUploads === 'yes')
  );
}

/**
 * The fixed question set. Order matters: each question may only depend on
 * answers to questions that come before it.
 */
export const QUESTIONS: readonly Question[] = [
  {
    id: 'visualization',
    shortTitle: '3D',
    title: 'How central is 3D to this application?',
    help: 'Decides whether a 3D engine is included at all.',
    defaultValue: 'primary',
    options: [
      { value: 'primary', label: 'The 3D view is the main workspace', description: 'Users spend most of their time in the 3D scene.' },
      { value: 'secondary', label: '3D is one panel among forms and dashboards', description: 'Lists, tables and details sit beside the 3D view.' },
      { value: 'none', label: 'No 3D needed', description: 'A 2D business application.' },
    ],
  },
  {
    id: 'sceneScale',
    shortTitle: 'Scene',
    title: 'What does the 3D scene represent?',
    help: 'Decides camera navigation and the default layout.',
    defaultValue: 'site',
    showIf: has3d,
    options: [
      { value: 'object', label: 'A single object or product', description: 'Viewer, configurator, inspection of one item.' },
      { value: 'site', label: 'A room, building, plant or site', description: 'Digital twin of a facility.' },
      { value: 'region', label: 'A large outdoor area', description: 'Terrain, map, routes — e.g. tracking a truck fleet.' },
    ],
  },
  {
    id: 'users',
    shortTitle: 'Users',
    title: 'Who uses the application, and how?',
    help: 'Decides whether a backend, database and real-time sync are needed.',
    defaultValue: 'single-device',
    options: [
      { value: 'single-device', label: 'One user on one device', description: 'Personal tool; data can stay on the device.' },
      { value: 'multi-user-separate', label: 'Many users, each with their own data', description: 'Users save and load their own work.' },
      { value: 'multi-user-live', label: 'Many users sharing the same live data', description: 'Everyone sees changes as they happen (multi-user).' },
    ],
  },
  {
    id: 'persistence',
    shortTitle: 'Saved data',
    title: 'Where should saved data live?',
    help: 'Only asked for single-user applications; multi-user always saves on the server.',
    defaultValue: 'browser',
    showIf: (a) => a.users === 'single-device',
    options: [
      { value: 'session', label: 'Nowhere — start fresh each time', description: 'Nothing is saved.' },
      { value: 'browser', label: 'In this browser', description: 'Browser localStorage; no server needed.' },
      { value: 'server', label: 'On a server', description: 'Survives clearing the browser and works across devices.' },
    ],
  },
  {
    id: 'externalData',
    shortTitle: 'External data',
    title: 'Will the application read data from another system?',
    help: 'External feeds are always read by the backend so credentials never reach the browser.',
    defaultValue: 'none',
    options: [
      { value: 'none', label: 'No', description: 'All data is created inside the app.' },
      { value: 'poll', label: 'Yes — poll an HTTP/REST API', description: 'e.g. fetch truck positions every 10 seconds.' },
      { value: 'stream', label: 'Yes — subscribe to a push stream', description: 'WebSocket, Server-Sent Events or similar.' },
    ],
  },
  {
    id: 'modelUploads',
    shortTitle: 'Uploads',
    title: 'Will users add their own 3D models while the app is running?',
    help: 'Uploads need server storage and the asset pipeline.',
    defaultValue: 'no',
    showIf: has3d,
    options: [
      { value: 'no', label: 'No — models ship with the application' },
      { value: 'yes', label: 'Yes — users upload .glb files' },
    ],
  },
  {
    id: 'targetDevices',
    shortTitle: 'Devices',
    title: 'Which devices must run the 3D view smoothly?',
    help: 'Decides mesh and texture compression.',
    defaultValue: 'mixed',
    showIf: has3d,
    options: [
      { value: 'desktop', label: 'Desktops / workstations', description: 'Dedicated GPUs, fast networks.' },
      { value: 'mixed', label: 'Laptops and tablets', description: 'Integrated GPUs, office Wi-Fi.' },
      { value: 'mobile', label: 'Phones included', description: 'Mobile GPUs and slow or metered networks.' },
    ],
  },
  {
    id: 'auth',
    shortTitle: 'Sign-in',
    title: 'Who should be able to sign in?',
    help: 'Only asked when the application has a backend.',
    defaultValue: 'none',
    showIf: needsBackend,
    options: [
      { value: 'none', label: 'No sign-in', description: 'Trusted internal network or a demo.' },
      { value: 'sso', label: 'Organization single sign-on (OIDC)', description: 'Keycloak, Microsoft Entra ID, Auth0 or another OIDC provider.' },
      { value: 'local', label: 'App-managed usernames and passwords', available: false, unavailableReason: 'Planned — not included in this build' },
    ],
  },
  {
    id: 'roles',
    shortTitle: 'Roles',
    title: 'Do different users need different permissions?',
    help: 'e.g. viewers can look, operators can change things, admins can manage.',
    defaultValue: 'no',
    showIf: (a) => needsBackend(a) && a.auth === 'sso',
    options: [
      { value: 'no', label: 'No — every signed-in user can do everything' },
      { value: 'yes', label: 'Yes — viewer / operator / admin roles' },
    ],
  },
  {
    id: 'scenario',
    shortTitle: 'Scenario',
    title: 'Which sample scenario should the project include?',
    help: 'A ready-made application that exercises the stack you chose, opened from the Scenario menu. Delete its folder when you start building your own. (You can add more than one on the review screen.)',
    defaultValue: 'rts-silicon',
    showIf: has3d,
    options: [
      { value: 'rts-silicon', label: 'RTS-SILICON — harvesters on a curved alien planet (sanity check, recommended)' },
      { value: 'rts-trucking', label: 'RTS-TRUCKING — live fleet tracking on a real map of the US' },
      { value: 'rts-emergency', label: 'RTS-EMERGENCY — hurricane-response mission planning and deconfliction' },
      { value: 'none', label: 'None — plain viewer with the sample model only' },
    ],
  },
];

export function getQuestion(id: QuestionId): Question {
  const q = QUESTIONS.find((x) => x.id === id);
  if (!q) throw new Error(`Unknown question: ${id}`);
  return q;
}

/** Questions that apply given the answers so far, in order. */
export function visibleQuestions(answers: AnswerMap): Question[] {
  return QUESTIONS.filter((q) => !q.showIf || q.showIf(answers));
}

/** Removes answers to questions that are no longer visible (e.g. after changing an earlier answer). */
export function pruneAnswers(answers: AnswerMap): AnswerMap {
  // Prune iteratively: hiding one question can hide another that depended on it.
  let current: AnswerMap = { ...answers };
  for (;;) {
    const visible = new Set(visibleQuestions(current).map((q) => q.id));
    const next: AnswerMap = {};
    for (const [k, v] of Object.entries(current)) {
      if (visible.has(k as QuestionId)) next[k as QuestionId] = v;
    }
    if (Object.keys(next).length === Object.keys(current).length) return next;
    current = next;
  }
}

/** Fills every visible, unanswered question with its default. */
export function withDefaults(answers: AnswerMap): AnswerMap {
  let current: AnswerMap = { ...answers };
  // Defaults can reveal further questions, so repeat until stable.
  for (let i = 0; i < QUESTIONS.length; i++) {
    let changed = false;
    for (const q of visibleQuestions(current)) {
      if (current[q.id] === undefined) {
        current[q.id] = q.defaultValue;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return pruneAnswers(current);
}

/** Validates that every answer refers to a known, selectable option. */
export function answerErrors(answers: AnswerMap): string[] {
  const errors: string[] = [];
  for (const [id, value] of Object.entries(answers)) {
    const q = QUESTIONS.find((x) => x.id === id);
    if (!q) {
      errors.push(`Unknown question "${id}".`);
      continue;
    }
    const opt = q.options.find((o) => o.value === value);
    if (!opt) errors.push(`"${value}" is not an option for "${q.title}".`);
    else if (opt.available === false) errors.push(`"${opt.label}" is not available yet.`);
  }
  return errors;
}
