import 'server-only';
import { cache } from 'react';
import { api } from './api';

export interface Stage { id: string; name: string; category: 'open' | 'won' | 'lost'; position: number; archived: boolean; isDefault: boolean }
export interface Agent { id: string; name: string; role: string; teamId: string | null; status: string }
export interface Area { id: string; name: string; slug: string; teamId: string | null }
export interface Team { id: string; name: string; leaderId: string | null; members: number }

export const getStages = cache(() => api<Stage[]>('/lead-stages'));
export const getAgents = cache(() => api<Agent[]>('/users/agents'));
export const getAreas = cache(() => api<Area[]>('/areas'));
export const getTeams = cache(() => api<Team[]>('/teams'));
