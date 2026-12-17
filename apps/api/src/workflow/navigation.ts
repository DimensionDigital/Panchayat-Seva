export type NavigationCommand = "start" | "exit" | "back" | "menu" | "help" | "optout" | "track";

const EXACT: Record<string, NavigationCommand> = {
  "ନମସ୍କାର": "start",
  "ନମସ୍କାର।": "start",
  "ହାଏ": "start",
  "ହାଇ": "start",
  "ବନ୍ଦ": "exit",
  "ବାହାର": "exit",
  "ବାହାରକୁ ଯାଆନ୍ତୁ": "exit",
  "ପଛକୁ": "back",
  "ମେନୁ": "menu",
  "ମୁଖ୍ୟ ମେନୁ": "menu",
  "ସହାୟତା": "help",
  "ଅଭିଯୋଗ ଦେଖନ୍ତୁ": "track",
  "ଗୁପ୍ତ ଅଭିଯୋଗ ଟ୍ରାକ୍": "track",
};

export function matchNavigation(text: string): NavigationCommand | null {
  const trimmed = text.trim();
  const exact = EXACT[trimmed];
  if (exact) return exact;
  const value = trimmed.toLowerCase();
  if (/^(hi|hello|hey|start|namaskar|namaskaram)$/.test(value)) return "start";
  if (/^(exit|quit|bye)$/.test(value)) return "exit";
  if (value === "back") return "back";
  if (value === "menu" || value === "main menu" || value === "mainmenu") return "menu";
  if (value === "help") return "help";
  if (value === "stop" || value === "unsubscribe") return "optout";
  if (/^(track grievance|track complaint|track)$/.test(value)) return "track";
  return null;
}

export function parseActionId(value: string): { generation: number; id: string } | null {
  const index = value.indexOf("~");
  if (index <= 0) return null;
  const generation = Number(value.slice(0, index));
  const id = value.slice(index + 1);
  if (!Number.isInteger(generation) || generation < 1 || !id) return null;
  return { generation, id };
}

export function encodeActionId(generation: number, id: string): string {
  return `${generation}~${id}`;
}

export function isGrievanceWorkflow(key: string): boolean {
  return key === "grievance" || key === "anonymous_grievance";
}

export function hasGrievanceDraft(context: {
  category?: string;
  districtId?: string;
  blockId?: string;
  gpId?: string;
  villageId?: string;
  districtName?: string;
  blockName?: string;
  gpName?: string;
  villageName?: string;
  description?: string;
  evidenceIds?: string[];
}): boolean {
  return Boolean(
    context.category ||
      context.districtId ||
      context.blockId ||
      context.gpId ||
      context.villageId ||
      context.districtName ||
      context.blockName ||
      context.gpName ||
      context.villageName ||
      context.description ||
      (context.evidenceIds && context.evidenceIds.length > 0),
  );
}
