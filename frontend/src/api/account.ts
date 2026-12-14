import { apiClient } from './client';
import type { Account } from '../types';

export async function getAccount(): Promise<Account> {
  const { data } = await apiClient.get<Account>('/api/account');
  return data;
}

export async function updateDisplayName(displayName: string): Promise<Account> {
  const { data } = await apiClient.put<Account>('/api/account', { displayName });
  return data;
}
