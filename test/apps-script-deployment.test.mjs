import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('the private hosted ERP declares the scopes needed to mail orders and recognize receipts', () => {
  const manifest=JSON.parse(readFileSync(new URL('../gas/loss/appsscript.json',import.meta.url),'utf8'));
  assert.deepEqual(manifest.webapp,{executeAs:'USER_DEPLOYING',access:'MYSELF'});
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.send_mail'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'));
});

test('web and API releases expose only their own entry point using identical service permissions', () => {
  const readManifest=relativePath=>JSON.parse(readFileSync(new URL(relativePath,import.meta.url),'utf8'));
  const {webapp,...webSettings}=readManifest('../gas/loss/appsscript.json');
  const {executionApi,...apiSettings}=readManifest('../deployment/api/appsscript.json');
  assert.deepEqual(webapp,{executeAs:'USER_DEPLOYING',access:'MYSELF'});
  assert.deepEqual(executionApi,{access:'MYSELF'});
  assert.equal(Object.hasOwn(webSettings,'executionApi'),false);
  assert.equal(Object.hasOwn(apiSettings,'webapp'),false);
  assert.deepEqual(apiSettings,webSettings);
});

test('the existing photo connectivity diagnostic makes one anonymous status request', () => {
  const calls=[],status=[];
  const context=vm.createContext({
    UrlFetchApp:{fetch(url,options) {
      calls.push({url,options});
      return {getResponseCode:()=>401};
    }},
    console:{log(code){status.push(code);}},
  });
  const source=readFileSync(new URL('../gas/cloud/PhotoVision.gs',import.meta.url),'utf8');
  vm.runInContext(source,context);
  context.verifyPhotoConnection();
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://api.openai.com/v1/models');
  assert.deepEqual(Object.keys(calls[0].options),['muteHttpExceptions']);
  assert.deepEqual(status,[401]);
});
