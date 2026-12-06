import type { ListQueryParams, Role } from './api';
import type { UserProfile } from './auth';

export type AdminUser = UserProfile;

export interface AdminUserSearchParams extends ListQueryParams {
  q?: string;
  role?: Role | '';
  active?: boolean;
  emailVerified?: boolean;
  createdFrom?: string; // ISO-8601 Instant
  createdTo?: string;   // ISO-8601 Instant
}

export interface AdminCreateUserRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: Role;
}

export interface AuditLogItem {
  id: number;
  actorId: number | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface AuditLogSearchParams extends ListQueryParams {
  actorId?: number;
  action?: string;
  entityType?: string;
  entityId?: number;
  from?: string; // ISO-8601 Instant
  to?: string;   // ISO-8601 Instant
}