import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSelection, parseSelectionUrl, cleanWord, savePayload, isTrustedWebUrl, safeWebPath } from '../src/core.ts';

const result = (text='resilient',translation='مرن',detectedSrcLang='en',target='ar')=>({text,translation,detectedSrcLang,target});
test('selection from Android handler retains punctuation and Unicode',()=>{
  const text='He said: “I’m ready” — نعم';
  assert.deepEqual(parseSelectionUrl('wordtap://translate?text='+encodeURIComponent(text)+'&from=selection'),{text,fromSelection:true});
});
test('reject malformed / foreign / empty / oversized selections',()=>{
  for(const raw of [null,'https://evil.example/translate?text=hi','wordtap://auth/callback?text=hi','wordtap://translate?text=%20','wordtap://translate?text='+ 'x'.repeat(2001)])assert.equal(parseSelectionUrl(raw),null);
  assert.equal(normalizeSelection({}), '');
});
test('preserves actual source language convention for identical foreign words',()=>{
  assert.equal(savePayload(result('was','كان')).p_text,'was');
  assert.equal(savePayload(result('was','ماذا','de')).p_text,'was::de');
  assert.equal(cleanWord('was::de'),'was');
});
test('Arabic to English lookup saved as foreign vocabulary for Arabic speakers',()=>{
  const p=savePayload(result('عميل','client','ar','en'));
  assert.equal(p.p_text,'client');
  assert.equal(p.p_translation,'عميل');
  assert.equal(p.p_src_lang,'en');
  assert.equal(p.p_target_lang,'ar');
});
test('validates database lengths without silently truncating words',()=>{
  assert.throws(()=>savePayload(result('x'.repeat(201))),/short phrase/);
  assert.throws(()=>savePayload(result('x'.repeat(198),'y','de')),/short phrase/);
  assert.throws(()=>savePayload(result('hello','')),/short phrase/);
});
test('word source and sentence are retained with language & translation',()=>{
  const p=savePayload(result(),'مرن','Android text selection','She remained resilient.');
  assert.equal(p.p_source_title,'Android text selection');
  assert.equal(p.p_sentence,'She remained resilient.');
  assert.equal(p.p_translation,'مرن');
});
test('only canonical HTTPS WordTap pages may receive web session',()=>{
  assert.equal(isTrustedWebUrl('https://wordtap.tech/practice'),true);
  for(const url of ['http://wordtap.tech/','https://wordtap.tech.evil.example','https://evil.example/?next=https://wordtap.tech','https://wordtap.tech@evil.example','javascript:alert(1)','https://user@wordtap.tech/'])assert.equal(isTrustedWebUrl(url),false,url);
  assert.equal(safeWebPath('/practice?easy=1'),'/practice?easy=1');
  assert.equal(safeWebPath('/practice?mode=learn'),'/practice?mode=learn');
  assert.equal(safeWebPath('//evil.example'),'/dashboard');
});
