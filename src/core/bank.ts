import { assetUrl, validateBank } from './questions';
import { KEYS, readJson, removeKey, writeJson } from './storage';
import type { Bank, Question } from './types';

export interface LoadedBank {
  bank: Bank;
  source: 'draft' | 'bundled';
  errors: string[];
}

let bundledCache: Bank | null = null;

/** Встроенный банк из public/questions/questions.json */
export async function fetchBundledBank(): Promise<Bank> {
  if (bundledCache) return bundledCache;
  const res = await fetch(assetUrl('questions/questions.json'), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Не удалось загрузить банк вопросов (${res.status})`);
  const json: unknown = await res.json();
  const check = validateBank(json);
  if (!check.ok || !check.bank) throw new Error(`Банк вопросов повреждён: ${check.errors[0]}`);
  bundledCache = check.bank;
  return bundledCache;
}

export function loadDraft(): Bank | null {
  const raw = readJson<unknown>(KEYS.draft, null);
  if (!raw) return null;
  const check = validateBank(raw);
  return check.ok && check.bank ? check.bank : null;
}

export function saveDraft(bank: Bank): boolean {
  return writeJson(KEYS.draft, bank);
}

export function clearDraft(): void {
  removeKey(KEYS.draft);
}

/** Черновик админки важнее встроенного банка: админ видит то, что правил последним. */
export async function loadBank(prefer: 'draft' | 'bundled' = 'draft'): Promise<LoadedBank> {
  const draft = prefer === 'draft' ? loadDraft() : null;
  if (draft) return { bank: draft, source: 'draft', errors: [] };
  try {
    const bank = await fetchBundledBank();
    return { bank, source: 'bundled', errors: [] };
  } catch (e) {
    return {
      bank: { meta: { title: 'Новогодний квиз', version: 1 }, questions: [] },
      source: 'bundled',
      errors: [e instanceof Error ? e.message : String(e)],
    };
  }
}

export function playableQuestions(bank: Bank): Question[] {
  return bank.questions.filter((q) => q.enabled !== false);
}
