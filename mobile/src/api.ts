import type { SupabaseClient } from '@supabase/supabase-js';
import { SITE } from './config';
import { cleanWord, normalizeSelection, savePayload, type Translation } from './core';
export type Word = {
  id: string; text: string; translation: string; src_lang: string; target_lang: string;
  part_of_speech?: string; pronunciation?: string; sentence?: string; learning_status?: string;
  is_easy?: boolean; next_review?: string; next_review_at?: string; created_at: string;
};
export type Stats = { xp: number; streak: number; today_xp: number; daily_goal: number };
export type Settings = { targetLang: string; translationProvider: 'wordtap' | 'google' | 'udictionary'; theme: 'light'|'dark'|'system' };
export const DEFAULT_SETTINGS: Settings = { targetLang: 'ar', translationProvider: 'google', theme: 'system' };
export async function translate(text: string, src: string, target: string, provider: string, signal?: AbortSignal, context = ""): Promise<Translation> {
  const normalized = normalizeSelection(text);
  if (!normalized) throw new Error('Enter or select 1–2,000 characters.');
  // POST keeps selected private text out of URL histories and CDN keys.
  const res = await fetch(SITE + '/api/translate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: normalized, src, target, provider, forceExact: true, context }), signal
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || typeof json.translation !== 'string' || !json.translation.trim()) {
    throw new Error(json?.error || 'Translation unavailable. Check your connection and try again.');
  }
  return { ...json, text: normalized, translation: json.translation,
    detectedSrcLang: typeof json.detectedSrcLang === 'string' ? json.detectedSrcLang : src, target };
}
export async function saveTranslation(client: SupabaseClient, result: Translation, meaning: string, source: string, sentence = "") {
  const args = savePayload(result, meaning, source, sentence);
  const { data, error } = await client.rpc('save_word', args);
  if (error) throw new Error(error.message);
  if (typeof data !== 'string' || !data) throw new Error('Server did not confirm the save.');
  // Metadata is optional; the core save is already committed and must never be retried automatically.
  const fields: Record<string, string> = {};
  if (result.detectedSrcLang === args.p_src_lang) {
    const pos = result.partsOfSpeech?.filter(Boolean).join(', ') || result.primaryPartOfSpeech;
    if (pos) fields.part_of_speech = pos.slice(0, 150);
    if (result.sourcePronunciation) fields.pronunciation = result.sourcePronunciation.slice(0, 150);
    const def = result.sourceDefinitions?.[0]?.text;
    if (def) fields.definition = def.slice(0, 500);
  }
  if (Object.keys(fields).length) { try { await client.from('words').update(fields).eq('id', data); } catch { /* Core save already succeeded. */ } }
  return data;
}
export async function fetchWords(client: SupabaseClient, page = 0, search = "") {
  let q = client.from('words').select('id,text,translation,src_lang,target_lang,part_of_speech,pronunciation,sentence,learning_status,is_easy,next_review,next_review_at,created_at')
    .order('created_at', { ascending: false }).order('id').range(page * 40, page * 40 + 39);
  if (search.trim()) q = q.ilike('text', '%' + search.trim().replace(/[%_\\]/g, '\\$&') + '%');
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data as Word[]).map(w => ({ ...w, text: cleanWord(w.text) }));
}
export async function fetchStats(client: SupabaseClient) {
  const [stats, words, due] = await Promise.all([
    client.from('user_stats').select('xp,streak,today_xp,daily_goal').maybeSingle(),
    client.from('words').select('id', { count: 'exact', head: true }),
    client.from('words').select('id', { count: 'exact', head: true }).lte('next_review', new Date().toISOString())
  ]);
  if (stats.error || words.error || due.error) throw new Error('Could not load your progress.');
  return { stats: (stats.data || { xp: 0, streak: 0, today_xp: 0, daily_goal: 20 }) as Stats, total: words.count || 0, due: due.count || 0 };
}
export async function getSettings(client: SupabaseClient): Promise<Settings> {
  const { data, error } = await client.from('user_settings').select('settings').maybeSingle();
  if (error) throw new Error(error.message);
  const s = data?.settings ?? {};
  return {
    targetLang: typeof s.targetLang === 'string' ? s.targetLang : 'ar',
    translationProvider: s.translationProvider === 'wordtap' || s.translationProvider === 'udictionary' ? s.translationProvider : 'google',
    theme: ['light','dark','system'].includes(s.theme) ? s.theme : 'system'
  };
}
export async function setSettings(client: SupabaseClient, patch: Partial<Settings>) {
  const { error } = await client.rpc('upsert_user_settings', { p_settings: patch });
  if (error) throw new Error(error.message);
}
export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e) return String(e.message);
  return 'Something went wrong. Please try again.';
}
