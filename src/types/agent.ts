export type AgentMessageRole = 'user' | 'assistant';

export interface AgentActionResult {
  tool: string;
  summary: string;
  success: boolean;
  result: string;
  data?: unknown;
}

export interface AgentChatMessage {
  id: string;
  role: AgentMessageRole;
  content: string;
  createdAt: string;
  actions?: AgentActionResult[];
}

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  instructions: string;
  toolIds: string[];
  enabled: boolean;
  builtIn?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgentToolAction {
  tool: string;
  summary: string;
  arguments: Record<string, unknown>;
}

export interface AgentTurnResponse {
  reply: string;
  actions: AgentToolAction[];
}

export interface AgentExecutionResult {
  success: boolean;
  summary: string;
  projectPatch?: Record<string, unknown>;
  nextProject?: import('./studio').Project;
  skills?: AgentSkill[];
  data?: unknown;
}