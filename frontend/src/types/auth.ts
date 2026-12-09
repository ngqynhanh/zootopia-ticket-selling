import type { Role } from './api';

export interface UserProfile {
    id: number;
    email: string;
    fullName: string;
    phone: string | null;
    dateOfBirth: string | null;
    avatarUrl: string | null;
    role: Role;
    emailVerified: boolean;
    active: boolean;
    createdAt?: string;
}

export interface LoginRequest {
    email: string;
    password: string;
}

export interface AuthTokenResponse {
    accessToken: string;
    tokenType?: string;
    expiresIn?: number;
    user?: UserProfile;
}

export interface RegisterRequest {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    dateOfBirth?: string;
}

export interface UpdateProfileRequest {
    fullName: string;
    phone?: string;
    dateOfBirth?: string;
}

export interface ChangePasswordRequest {
    currentPassword: string;
    newPassword: string;
}