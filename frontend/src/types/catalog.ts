import type { ListQueryParams } from './api';

export type TicketCategory = 'GATE' | 'TRAIN' | 'TOUR' | 'PASS' | 'SERVICE';

export interface TicketType {
  id: number;
  code: string;
  name: string;
  category: TicketCategory;
  description: string | null;
  price: number;
  minHeightCm: number | null;
  maxHeightCm: number | null;
  minQuantity: number;
  entriesPerUnit: number;
  validityDays: number;
  displayOrder: number;
  active: boolean;
  updatedAt: string;
}

export interface TicketTypeRequest {
  code: string;
  name: string;
  category: TicketCategory;
  description?: string | null;
  price: number;
  minHeightCm?: number | null;
  maxHeightCm?: number | null;
  minQuantity: number;
  entriesPerUnit: number;
  validityDays: number;
  displayOrder?: number | null;
}

export interface TicketTypeSearchParams extends ListQueryParams {
  q?: string;
  category?: TicketCategory | '';
  active?: boolean;
  minPrice?: number;
  maxPrice?: number;
  heightCm?: number;
}

export interface Combo {
  id: number;
  code: string;
  name: string;
  description: string | null;
  price: number;
  durationMinutes: number;
  minParticipants: number;
  maxParticipants: number | null;
  minAge: number | null;
  imageUrl: string | null;
  active: boolean;
  updatedAt: string;
}

export interface ComboRequest {
  code: string;
  name: string;
  description?: string | null;
  price: number;
  durationMinutes: number;
  minParticipants: number;
  maxParticipants?: number | null;
  minAge?: number | null;
  imageUrl?: string | null;
}

export interface ComboSearchParams extends ListQueryParams {
  q?: string;
  active?: boolean;
  minPrice?: number;
  maxPrice?: number;
  maxDuration?: number;
  groupSize?: number;
  age?: number;
}

export type PublicSettings = Record<string, string>;

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  GATE: 'Vé cổng',
  TRAIN: 'Xe lửa / Xe điện',
  TOUR: 'Tour xe điện',
  PASS: 'Vé tập / Vé tháng',
  SERVICE: 'Dịch vụ bổ sung',
};