const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, 'renderer.js'), 'utf8');
const code = source.slice(source.indexOf('  let tokenRefreshPromise = null;'), source.indexOf('  // Save or Toggle Word Handler'));
function harness(fetch, session = {owned:true, access_token:'old', refresh_token:'refresh', expires_at:0}) {
  const context = vm.createContext({userSession:session, navigator:{onLine:true}, fetch, AbortSignal, Date, console:{warn(){}}, SUPABASE_URL:'https://example.test', SUPABASE_ANON_KEY:'public', connectionIssue:null, window:{WordTapAPI:{saveConfig:async()=>{}}}, updateAccountUI(){}, showLoginGate(){}});
  vm.runInContext(code,context);
  return context;
}
test('refresh is bounded, deduplicated and updates rotated credentials', async () => {
  let calls=0;
  const c=harness(async (_url, request)=>{calls++; assert.ok(request.signal); return {ok:true,json:async()=>({access_token:'new',refresh_token:'rotated',expires_in:3600})};});
  assert.deepEqual(await Promise.all([c.getValidToken(),c.getValidToken(true)]),['new','new']);
  assert.equal(calls,1); assert.equal(c.userSession.refresh_token,'rotated');
});
test('expired refresh token requires new login and offline never calls network', async () => {
  let calls=0;
  const c=harness(async()=>{calls++;return {ok:false,status:401};});
  assert.equal(await c.getValidToken(true),null); assert.equal(c.connectionIssue,'auth_expired');
  c.navigator.onLine=false; assert.equal(await c.getValidToken(true),null); assert.equal(calls,1);
});
test('late refresh cannot overwrite a newly signed-in account', async () => {
  let finish;
  const c=harness(()=>new Promise(resolve=>{finish=resolve;}));
  const promise=c.getValidToken(true);
  c.userSession={owned:true,access_token:'other',refresh_token:'other'};
  finish({ok:true,json:async()=>({access_token:'wrong',refresh_token:'wrong'})});
  assert.equal(await promise,null); assert.equal(c.userSession.access_token,'other');
});
