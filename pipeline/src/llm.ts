// Rozhraní LLM klienta. Reálný Gemini klient (milník D) se zapojí sem; zde jen kontrakt.
export type LlmPurpose = 'writer' | 'checker';

export interface GenerateJsonOptions {
  model: string;
  system: string;
  prompt: string;
  /** Podmnožina OpenAPI schématu kompatibilní s Gemini (type/properties/required/items/enum). */
  schema: object;
  purpose: LlmPurpose;
}

export interface LlmClient {
  generateJson<T>(o: GenerateJsonOptions): Promise<T>;
}
