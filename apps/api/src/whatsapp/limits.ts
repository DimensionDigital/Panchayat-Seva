export const WHATSAPP_LIMITS = {
  textBody: 4096,
  interactiveBody: 1024,
  footer: 60,
  buttonTitle: 20,
  buttonId: 256,
  maxButtons: 3,
  listButton: 20,
  sectionTitle: 24,
  rowTitle: 24,
  rowDescription: 72,
  rowId: 200,
  maxRows: 10,
  maxSections: 10,
} as const;

export interface OutboundDraft {
  kind: "text" | "buttons" | "list";
  body: string;
  footer?: string;
  buttons?: { id: string; title: string }[];
  listButton?: string;
  sections?: { title: string; rows: { id: string; title: string; description?: string }[] }[];
}

export function validateOutbound(draft: OutboundDraft): string | null {
  if (!draft.body.trim()) return "empty body";
  if (draft.kind === "text" && draft.body.length > WHATSAPP_LIMITS.textBody) return "text too long";
  if (draft.kind !== "text" && draft.body.length > WHATSAPP_LIMITS.interactiveBody) return "interactive body too long";
  if (draft.footer && draft.footer.length > WHATSAPP_LIMITS.footer) return "footer too long";
  if (draft.kind === "buttons") {
    const buttons = draft.buttons ?? [];
    if (buttons.length < 1 || buttons.length > WHATSAPP_LIMITS.maxButtons) return "button count";
    for (const button of buttons) {
      if (!button.title.trim() || button.title.length > WHATSAPP_LIMITS.buttonTitle) return `button title:${button.title}`;
      if (!button.id || button.id.length > WHATSAPP_LIMITS.buttonId) return "button id";
    }
  }
  if (draft.kind === "list") {
    if (!draft.listButton || draft.listButton.length > WHATSAPP_LIMITS.listButton) return "list button";
    const sections = draft.sections ?? [];
    if (sections.length < 1 || sections.length > WHATSAPP_LIMITS.maxSections) return "section count";
    const rows = sections.flatMap((section) => section.rows);
    if (rows.length < 1 || rows.length > WHATSAPP_LIMITS.maxRows) return "row count";
    for (const section of sections) {
      if (!section.title.trim() || section.title.length > WHATSAPP_LIMITS.sectionTitle) return `section:${section.title}`;
      if (section.rows.length < 1) return "empty section";
    }
    for (const row of rows) {
      if (!row.title.trim() || row.title.length > WHATSAPP_LIMITS.rowTitle) return `row title:${row.title}`;
      if (row.description && row.description.length > WHATSAPP_LIMITS.rowDescription) return "row description";
      if (!row.id || row.id.length > WHATSAPP_LIMITS.rowId) return "row id";
    }
  }
  return null;
}
