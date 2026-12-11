import test from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_SYSTEM_RULES, AGENT_TOOL_CATALOG, DEFAULT_AGENT_SKILLS } from './agent-capabilities';
import { createBlankProject } from './demo-data';
import { executeAgentAction, type AgentExecutionContext } from './agent-executor';
import { CINEMATIC_LOOK_CATALOG } from './cinematic-look-catalog';
import type { AgentToolAction } from '../types/agent';
import type { ApiConnectionMetadata, NativeAiProvider, Project, TaskRoutingRule } from '../types/studio';

function makeContext(project = createBlankProject()) {
  let current = project;
  let routing: TaskRoutingRule[] = [];
  const connections: ApiConnectionMetadata[] = [];
  const context: AgentExecutionContext = {
    get project() { return current; },
    projects: [project],
    connections,
    modelIds: ['auto-universal'],
    get routing() { return routing; },
    providerKey: 'gemini' as NativeAiProvider,
    modelName: 'gemini-4-hydrogen',
    onUpdateProject: (patch) => { current = { ...current, ...patch, updatedAt: new Date().toISOString() }; },
    onCreateProject: (name, description, musicGenreStyle) => {
      const fresh = createBlankProject();
      if (name) fresh.name = name;
      if (description) fresh.description = description;
      if (musicGenreStyle) fresh.musicGenreStyle = musicGenreStyle;
      current = fresh;
      return fresh;
    },
    onSwitchProject: (id) => id === current.id ? current : null,
    onRenameProject: async (id, name) => { if (id === current.id) current = { ...current, name }; },
    onDuplicateProject: async (id) => id === current.id ? { ...current, id: current.id + '-copy', name: current.name + ' (Copy)' } : null,
    onToggleArchiveProject: async (id) => {
      if (id !== current.id) return null;
      current = { ...current, status: current.status === 'Archived' ? 'Draft' : 'Archived' };
      return current;
    },
    onUpdateRouting: async (next) => { routing = next; },
    skills: [],
    onUpdateSkills: async () => undefined,
    onNavigateToStudioStep: () => undefined,
  };
  return { context, getProject: () => current, getRouting: () => routing };
}

function action(tool: string, args: Record<string, unknown> = {}): AgentToolAction {
  return { tool, summary: 'test action', arguments: args };
}

test('Agent tool catalog has unique stable IDs and every built-in Skill uses known tools', () => {
  const ids = AGENT_TOOL_CATALOG.map((tool) => tool.id);
  assert.equal(new Set(ids).size, ids.length);
  const allowed = new Set(ids);
  for (const skill of DEFAULT_AGENT_SKILLS) {
    assert.ok(skill.toolIds.every((id) => allowed.has(id)), skill.name);
  }
  assert.match(AGENT_SYSTEM_RULES, /Never invent tool IDs/);
  assert.match(AGENT_SYSTEM_RULES, /API key values/);
});

test('Agent updates camera direction only with supported movement and shot IDs', async () => {
  const state = makeContext();
  const result = await executeAgentAction(action('update_camera_direction', {
    autoDirection: false,
    selectedShotTypes: ['close-up', 'invented-type'],
    selectedMovements: ['dolly-in', 'invalid-camera-move'],
    framing: 'Centered',
  }), state.context);
  assert.equal(result.success, true);
  assert.deepEqual(state.getProject().cameraDirection.selectedShotTypes, ['close-up']);
  assert.deepEqual(state.getProject().cameraDirection.selectedMovements, ['dolly-in']);
  assert.equal(state.getProject().cameraDirection.framing, 'Centered');
});

test('Agent can configure Pro Camera with a bounded frame-based timeline', async () => {
  const state = makeContext();
  const result = await executeAgentAction(action('configure_pro_camera_timeline', {
    enabled: true,
    durationSec: 4,
    fps: 24,
    keyframes: [
      { frame: 0, azimuthDeg: 15, elevationDeg: 5, distanceM: 5, focalLengthMm: 35, interpolationToNext: 'ease-in-out' },
      { frame: 200, azimuthDeg: 60, elevationDeg: 22, distanceM: 3, focalLengthMm: 85, interpolationToNext: 'linear' },
    ],
  }), state.context);
  assert.equal(result.success, true);
  assert.equal(state.getProject().proCamera?.enabled, true);
  assert.equal(state.getProject().proCamera?.keyframes.at(-1)?.frame, 95);
});

test('Agent applies only real Cinematic Look Library technique IDs', async () => {
  const state = makeContext();
  const valid = CINEMATIC_LOOK_CATALOG[0].id;
  const result = await executeAgentAction(action('set_cinematic_look', {
    selectedItemIds: [valid, 'made-up-look'],
  }), state.context);
  assert.equal(result.success, true);
  assert.deepEqual(state.getProject().cinematicLook?.selectedItemIds, [valid]);
});

test('Agent shot editor normalizes contiguous timings and filters references', async () => {
  const state = makeContext();
  const project: Project = {
    ...state.getProject(),
    assets: [
      { id: 'c1', projectId: 'p1', category: 'character', refTag: '@image1', name: 'hero.png', mimeType: 'image/png', sizeBytes: 1000, roleLabel: 'Hero', processingStatus: 'ready' },
      { id: 'e1', projectId: 'p1', category: 'environment', refTag: '@image2', name: 'street.png', mimeType: 'image/png', sizeBytes: 1000, roleLabel: 'Street', processingStatus: 'ready' },
    ],
  };
  state.context.onUpdateProject({ assets: project.assets });
  const result = await executeAgentAction(action('edit_shot_timeline', {
    shots: [
      { durationSec: 3, shotType: 'wide-shot', movement: 'dolly-in', subjectAndPerformance: 'Hero enters the street', referenceTags: ['@image1', '@image2', '@audio1', '@bad'] },
      { durationSec: 3, shotType: 'close-up', movement: 'static', subjectAndPerformance: 'Hero close-up', referenceTags: ['@image1'] },
    ],
  }), state.context);
  assert.equal(result.success, true);
  assert.equal(state.getProject().shots.length, 2);
  assert.equal(state.getProject().shots[0].startSec, 0);
  assert.equal(state.getProject().shots[0].endSec, 7.5);
  assert.deepEqual(state.getProject().shots[0].referenceTags, ['@image1', '@image2']);
  assert.equal(state.getProject().shots[1].endSec, 15);
});

test('Agent cannot switch to a project outside the local project list', async () => {
  const state = makeContext();
  const result = await executeAgentAction(action('switch_project', { projectId: 'unknown-project' }), state.context);
  assert.equal(result.success, false);
});


test('Agent can duplicate and archive/restore projects without destructive deletion', async () => {
  const state = makeContext();
  const duplicate = await executeAgentAction(action('duplicate_project', { projectId: state.getProject().id }), state.context);
  assert.equal(duplicate.success, true);
  assert.equal((duplicate.data as { projectId: string }).projectId, state.getProject().id + '-copy');

  const archived = await executeAgentAction(action('toggle_project_archive', { projectId: state.getProject().id }), state.context);
  assert.equal(archived.success, true);
  assert.equal(state.getProject().status, 'Archived');

  const restored = await executeAgentAction(action('toggle_project_archive', { projectId: state.getProject().id }), state.context);
  assert.equal(restored.success, true);
  assert.equal(state.getProject().status, 'Draft');
});
