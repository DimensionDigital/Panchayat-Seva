import { z } from "zod";

export const DATA_ORIGIN = "synthetic_demonstration" as const;

export const adminRoles = ["demo_admin", "grievance_officer", "board_viewer"] as const;
export const adminRoleSchema = z.enum(adminRoles);
export type AdminRole = z.infer<typeof adminRoleSchema>;

export const grievanceStatuses = [
  "submitted",
  "assigned",
  "in_progress",
  "resolved",
  "closed",
] as const;
export const grievanceStatusSchema = z.enum(grievanceStatuses);
export type GrievanceStatus = z.infer<typeof grievanceStatusSchema>;

export const applicationStatuses = [
  "submitted",
  "under_verification",
  "approved",
  "rejected",
  "completed",
] as const;

export const languages = ["en", "or"] as const;
export type Language = (typeof languages)[number];

export const ALLOWED_GRIEVANCE_TRANSITIONS: Record<GrievanceStatus, readonly GrievanceStatus[]> = {
  submitted: ["assigned"],
  assigned: ["in_progress"],
  in_progress: ["resolved"],
  resolved: ["closed"],
  closed: [],
};

export function allowedTransitions(from: GrievanceStatus): GrievanceStatus[] {
  return [...ALLOWED_GRIEVANCE_TRANSITIONS[from]];
}

export function canTransition(from: GrievanceStatus, to: GrievanceStatus): boolean {
  return ALLOWED_GRIEVANCE_TRANSITIONS[from].includes(to);
}

export const loginSchema = z.object({
  username: z.string().trim().min(3).max(64),
  password: z.string().min(12).max(128),
});

export const statusUpdateSchema = z.object({
  status: grievanceStatusSchema,
  authorityId: z.string().min(1).max(64).optional(),
  publicRemark: z.string().trim().max(500).optional(),
  internalRemark: z.string().trim().max(1000).optional(),
});

export const MUTATING_ROLES = ["demo_admin", "grievance_officer"] as const;

export function roleCanMutate(role: AdminRole): boolean {
  return (MUTATING_ROLES as readonly string[]).includes(role);
}
