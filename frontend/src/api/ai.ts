import { apiClient } from './client';

export interface GenerateDescriptionRequest {
  productName: string;
  categoryName: string;
  keywords?: string;
}

export async function generateProductDescription(
  request: GenerateDescriptionRequest,
): Promise<string> {
  const { data } = await apiClient.post<{ description: string }>(
    '/api/ai/generate-description',
    request,
  );
  return data.description;
}

export interface SuggestPriceRequest {
  productName: string;
  categoryName: string;
  description?: string;
}

export interface PriceSuggestion {
  suggestedPrice: number;
  reasoning: string;
}

export async function suggestPrice(request: SuggestPriceRequest): Promise<PriceSuggestion> {
  const { data } = await apiClient.post<PriceSuggestion>('/api/ai/suggest-price', request);
  return data;
}
