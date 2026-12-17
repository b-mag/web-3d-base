/**
 * Core types shared by the wizard UI, the generator service and the tests.
 * Nothing in this package touches the DOM or the file system, so it is fully unit-testable.
 */

/** Every component slot the generated stack is built from. */
export const CATEGORY_IDS = [
  'frontend',
  'buildTool',
  'renderer3d',
  'cameraControls',
  'backend',
  'realtime',
  'storage',
  'database',
  'auth',
  'identityProvider',
  'authorization',
  'assetStorage',
  'meshCompression',
  'textureCompression',
  'externalFeed',
  'unitTesting',
  'e2eTesting',
  'sanityScenario',
  'scenarioTrucking',
  'scenarioEmergency',
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

/** The chosen option value for every category. */
export type StackSelection = Record<CategoryId, string>;

/** Requirement map: "for this option to work, category X must be one of these values". */
export type Requirements = Partial<Record<CategoryId, readonly string[]>>;

export interface ComponentOption {
  value: string;
  label: string;
  description: string;
  /** False = shown in the dropdown but cannot be selected (planned / not in this build). */
  available: boolean;
  unavailableReason?: string;
  requires?: Requirements;
  /** Marks the "nothing" choice for a category, used when suggesting fixes. */
  isNone?: boolean;
}

export interface ComponentCategory {
  id: CategoryId;
  label: string;
  group: 'Client' | '3D' | 'Server' | 'Data' | 'Security' | 'Assets' | 'Integration' | 'Quality' | 'Sanity check';
  description: string;
  options: readonly ComponentOption[];
}

export type AnswerMap = Partial<Record<QuestionId, string>>;

export const QUESTION_IDS = [
  'visualization',
  'sceneScale',
  'users',
  'persistence',
  'externalData',
  'modelUploads',
  'targetDevices',
  'auth',
  'roles',
  'scenario',
] as const;

export type QuestionId = (typeof QUESTION_IDS)[number];

export interface QuestionOption {
  value: string;
  label: string;
  description?: string;
  available?: boolean;
  unavailableReason?: string;
}

export interface Question {
  id: QuestionId;
  title: string;
  /** Two-word name shown beside the answer in the wizard's step rail. */
  shortTitle: string;
  help: string;
  options: readonly QuestionOption[];
  defaultValue: string;
  /** Question is asked only when this returns true for the answers given so far. */
  showIf?: (answers: AnswerMap) => boolean;
}

export const LAYOUT_IDS = ['immersive-hud', 'sidebar-inspector', 'topbar-bottompanel'] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

export interface LayoutDefinition {
  id: LayoutId;
  name: string;
  summary: string;
  bestFor: string;
  /** Regions rendered by the generated shell, used by the wizard preview. */
  regions: readonly string[];
}

export interface Recommendation {
  selection: StackSelection;
  /** Human-readable reason for each category's recommended value. */
  rationale: Record<CategoryId, string>;
  layout: LayoutId;
  layoutRationale: string;
}

export interface ConflictFix {
  label: string;
  changes: Partial<StackSelection>;
}

export interface Conflict {
  category: CategoryId;
  message: string;
  fixes: ConflictFix[];
}

export interface ProjectSpec {
  generatorVersion: string;
  projectName: string;
  layout: LayoutId;
  selection: StackSelection;
  answers: AnswerMap;
  createdAt: string;
}
