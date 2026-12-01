import test from 'node:test';
import assert from 'node:assert/strict';
import {formatLoginName} from '../lib/login-name.mjs';
function type(input){let value='';for(const letter of input)value=formatLoginName(value+letter,value);return value;}
test('standard username can be typed or pasted without the separator',()=>{
  assert.equal(type('pgom'),'P/GOM');
  assert.equal(formatLoginName('pgom'),'P/GOM');
  assert.equal(formatLoginName('p/gom'),'P/GOM');
  assert.equal(type('ab'),'A/B');
  assert.equal(formatLoginName('P/GO','P/GOM'),'P/GO');
  assert.equal(formatLoginName('P/','P/G'),'P');
  assert.equal(formatLoginName('','P'),'');
});
test('primary admin email and longer legacy identifiers remain usable',()=>{
  assert.equal(type('administrator@example.com').toLowerCase(),'administrator@example.com');
  assert.equal(type('admin'),'ADMIN');
  assert.equal(type('jdoe@example.com').toLowerCase(),'jdoe@example.com');
  assert.equal(formatLoginName('admin@example.com'),'admin@example.com');
  assert.equal(formatLoginName('P/GOM@users.staff-travel.example.com'),'P/GOM@users.staff-travel.example.com');
});
