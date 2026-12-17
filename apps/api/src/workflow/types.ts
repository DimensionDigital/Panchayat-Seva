import type { Language } from "../localization/i18n";

export type NodeType =
  | "text"
  | "buttons"
  | "list"
  | "text_input"
  | "lookup"
  | "branch"
  | "confirmation"
  | "attachment"
  | "persist"
  | "result"
  | "main_menu"
  | "exit";

export interface WorkflowNode {
  id: string;
  type: NodeType;
  messageKey?: string;
  auto?: boolean;
  autoAction?: string;
  renderAction?: string;
  submitAction?: string;
  buttons?: { id: string; labelKey: string }[];
  rows?: { id: string; titleKey: string; descriptionKey?: string; sectionKey: string }[];
  listButtonKey?: string;
  navigation?: boolean;
  input?: {
    field:
      | "citizenCode"
      | "description"
      | "applicationRef"
      | "trackRef"
      | "faqQuery"
      | "otpCode"
      | "complaintTemplate"
      | "templateFix";
    pattern?: string;
    minLength?: number;
    maxLength?: number;
    errorKey: string;
    rejectSensitiveIdentifiers?: boolean;
    uppercase?: boolean;
  };
  transitions: Record<string, string>;
}

export interface WorkflowDefinition {
  key: string;
  version: number;
  entryNodeId: string;
  nodes: Record<string, WorkflowNode>;
}

export interface FlowContext {
  generation: number;
  consentGranted?: boolean;
  citizenCode?: string;
  profileName?: string;
  profileCareOf?: string;
  profileVillage?: string;
  profileGp?: string;
  profileBlock?: string;
  profileBlockNote?: string;
  schemeId?: string;
  questionIndex?: number;
  answers?: Record<string, string>;
  applicationRef?: string;
  facilityCode?: string;
  category?: string;
  districtId?: string;
  blockId?: string;
  gpId?: string;
  villageId?: string;
  districtName?: string;
  blockName?: string;
  gpName?: string;
  villageName?: string;
  locationLabel?: string;
  description?: string;
  evidenceIds?: string[];
  evidenceLabel?: string;
  idempotencyKey?: string;
  editing?: boolean;
  resultText?: string;
  reference?: string;
  authorityName?: string;
  trackRef?: string;
  trackOffset?: number;
  trackMode?: "active" | "history";
  similarRef?: string;
  faqCategoryId?: string;
  faqId?: string;
  faqQuery?: string;
  relatedWorkflow?: string;
  pendingCitizenId?: string;
  resumeNodeId?: string;
  draftRevision?: number;
  otpCode?: string;
  resumeWorkflow?: string;
  authSessionId?: string;
  authGeneration?: number;
  collectMode?: "template" | "guided";
  complaintTemplate?: string;
  templateFix?: string;
  templateMissingField?: string;
}

export interface SessionState {
  id: string;
  waId: string;
  citizenId: string | null;
  language: Language;
  workflowKey: string;
  workflowVersion: number;
  nodeId: string;
  context: FlowContext;
  backStack: string[];
  status: "active" | "closed" | "expired";
}

export type UserInput =
  | { kind: "text"; text: string }
  | { kind: "action"; actionId: string }
  | { kind: "image"; evidenceId?: string; rejected?: boolean }
  | { kind: "unsupported" };

export function freshContext(partial: Partial<FlowContext> = {}): FlowContext {
  return { generation: 0, answers: {}, ...partial };
}
