import test from 'node:test';
import assert from 'node:assert/strict';
import {safeLink,validateDeliverable,MAX_FILE_SIZE} from '../src/services/deliverableValidation.ts';
test('accept each of three submission modes independently',()=>{assert.equal(validateDeliverable(' Done ','',[]).description,'Done');assert.deepEqual(validateDeliverable('','https://example.com',[]).links,['https://example.com']);assert.doesNotThrow(()=>validateDeliverable('','',[{name:'report.pdf',size:20}]));});
test('reject empty submission, unsafe links, oversized and unsupported files',()=>{assert.throws(()=>validateDeliverable(' ','',[]));assert.equal(safeLink('javascript:alert(1)'),false);assert.equal(safeLink('https://user:pw@example.com'),false);assert.throws(()=>validateDeliverable('','',[{name:'report.pdf',size:MAX_FILE_SIZE+1}]));assert.throws(()=>validateDeliverable('','',[{name:'run.exe',size:10}]));});
test('deduplicate links and enforce attachment counts',()=>{assert.equal(validateDeliverable('','https://example.com\nhttps://example.com',[]).links.length,1);assert.throws(()=>validateDeliverable('','',Array.from({length:6},()=>({name:'a.pdf',size:10}))));});
