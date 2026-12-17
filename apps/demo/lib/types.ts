export type ChatKind = "text" | "buttons" | "list" | "image";

export interface ChatMessage {
  id: string;
  role: "citizen" | "service";
  createdAt: string;
  kind: ChatKind;
  body: string;
  footer?: string;
  buttons?: { id: string; title: string }[];
  listButton?: string;
  sections?: { title: string; rows: { id: string; title: string; description?: string }[] }[];
}

export interface ServiceStatus {
  ok: boolean;
  database: boolean;
  channel: boolean;
  whatsappIndependent: true;
}
