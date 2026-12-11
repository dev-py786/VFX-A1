import type {
  ApiConnectionMetadata,
  AppSettings,
  Project,
  TaskRoutingRule,
} from '../types/studio';
import type { AgentChatMessage, AgentSkill } from '../types/agent';
import { DEFAULT_AGENT_SKILLS } from './agent-capabilities';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_CONNECTIONS,
  DEFAULT_TASK_ROUTING,
} from './presets';

const DB_NAME = 'faraz_vfx_studio_local_v1';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA = 'media_blobs';
const STORE_META = 'app_meta';

function openStudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA);
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function listLocalProjects(): Promise<Project[]> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const store = tx.objectStore(STORE_PROJECTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as Project[]) || [];
        items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveLocalProject(project: Project): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalProject(projectId: string, deleteMediaKeys: string[] = []): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const stores = deleteMediaKeys.length > 0 ? [STORE_PROJECTS, STORE_MEDIA] : [STORE_PROJECTS];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(projectId);
    if (deleteMediaKeys.length > 0) {
      const mediaStore = tx.objectStore(STORE_MEDIA);
      for (const key of deleteMediaKeys) {
        mediaStore.delete(key);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getMediaBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(key);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteMediaBlob(key: string): Promise<void> {
  try {
    const db = await openStudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup error if DB unavailable
  }
}

export async function loadAppSettings(): Promise<AppSettings> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      const settingsRequest = store.get('app_settings');
      const migrationRequest = store.get('ui_language_fa_migrated_v1');
      let settingsReady = false;
      let migrationReady = false;
      let storedSettings: Partial<AppSettings> | undefined;
      let migrationComplete = false;

      const finish = () => {
        if (!settingsReady || !migrationReady) return;
        const settings = { ...DEFAULT_APP_SETTINGS, ...(storedSettings ?? {}) };
        if (!migrationComplete) {
          // First launch after the Persian UI update: switch legacy installations
          // to Persian once. Later manual language choices are always preserved.
          settings.uiLanguage = 'fa';
          store.put(true, 'ui_language_fa_migrated_v1');
          store.put(settings, 'app_settings');
        }
        resolve(settings);
      };

      settingsRequest.onsuccess = () => {
        storedSettings = settingsRequest.result as Partial<AppSettings> | undefined;
        settingsReady = true;
        finish();
      };
      settingsRequest.onerror = () => {
        settingsReady = true;
        finish();
      };
      migrationRequest.onsuccess = () => {
        migrationComplete = Boolean(migrationRequest.result);
        migrationReady = true;
        finish();
      };
      migrationRequest.onerror = () => {
        migrationReady = true;
        finish();
      };
    });
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(settings, 'app_settings');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadApiConnections(): Promise<ApiConnectionMetadata[]> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('api_connections');
      req.onsuccess = () => {
        const stored = req.result as ApiConnectionMetadata[] | undefined;
        resolve(
          stored && stored.length > 0
            ? [
                ...DEFAULT_CONNECTIONS.map((defaults) => {
                  const existing = stored.find((connection) => connection.id === defaults.id);
                  return {
                    ...defaults,
                    ...(existing ?? {}),
                    // Provider credentials always come from server Secrets, never IndexedDB.
                    providerKey: defaults.providerKey,
                    authMethod: defaults.authMethod,
                    secretEnvVarName: defaults.secretEnvVarName,
                    baseUrl: defaults.baseUrl,
                    endpoints: defaults.endpoints,
                    secretConfiguredOnServer: false,
                    isBuiltIn: true,
                  };
                }),
                ...stored.filter((connection) => !DEFAULT_CONNECTIONS.some((defaults) => defaults.id === connection.id))
                  .map((connection) => ({ ...connection, authMethod: 'None' as const, secretEnvVarName: '', secretConfiguredOnServer: false })),
              ]
            : DEFAULT_CONNECTIONS,
        );
      };
      req.onerror = () => resolve(DEFAULT_CONNECTIONS);
    });
  } catch {
    return DEFAULT_CONNECTIONS;
  }
}

export async function saveApiConnections(connections: ApiConnectionMetadata[]): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    // Strip any accidental secret fields defensively before storing locally
    const sanitized = connections.map((c) => ({
      ...c,
      authMethod: 'None' as const,
      secretEnvVarName: '',
      secretConfiguredOnServer: false,
    }));
    tx.objectStore(STORE_META).put(sanitized, 'api_connections');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadTaskRouting(): Promise<TaskRoutingRule[]> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('task_routing');
      req.onsuccess = () => {
        const stored = req.result as TaskRoutingRule[] | undefined;
        resolve(stored && stored.length > 0 ? stored : DEFAULT_TASK_ROUTING);
      };
      req.onerror = () => resolve(DEFAULT_TASK_ROUTING);
    });
  } catch {
    return DEFAULT_TASK_ROUTING;
  }
}

export async function saveTaskRouting(rules: TaskRoutingRule[]): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(rules, 'task_routing');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllLocalStudioData(): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_MEDIA, STORE_META], 'readwrite');
    tx.objectStore(STORE_PROJECTS).clear();
    tx.objectStore(STORE_MEDIA).clear();
    tx.objectStore(STORE_META).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}


export async function loadAgentSkills(): Promise<AgentSkill[]> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('agent_skills');
      req.onsuccess = () => {
        const stored = req.result as AgentSkill[] | undefined;
        if (!stored || stored.length === 0) {
          resolve(DEFAULT_AGENT_SKILLS);
          return;
        }
        // New built-in skills are merged into older local installations without
        // overwriting the user's saved edits or custom skills.
        const merged = DEFAULT_AGENT_SKILLS.map((base) => {
          const existing = stored.find((skill) => skill.id === base.id);
          return existing ? { ...base, ...existing, builtIn: true } : base;
        });
        resolve([
          ...merged,
          ...stored.filter((skill) => !DEFAULT_AGENT_SKILLS.some((base) => base.id === skill.id)),
        ]);
      };
      req.onerror = () => resolve(DEFAULT_AGENT_SKILLS);
    });
  } catch {
    return DEFAULT_AGENT_SKILLS;
  }
}

export async function saveAgentSkills(skills: AgentSkill[]): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(skills.slice(0, 40), 'agent_skills');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAgentSession(): Promise<AgentChatMessage[]> {
  try {
    const db = await openStudioDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('agent_session');
      req.onsuccess = () => {
        const stored = req.result as AgentChatMessage[] | undefined;
        resolve(Array.isArray(stored) ? stored.slice(-80) : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveAgentSession(messages: AgentChatMessage[]): Promise<void> {
  const db = await openStudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(messages.slice(-80), 'agent_session');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
