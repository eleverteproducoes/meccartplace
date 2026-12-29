import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const sql=readFileSync('infra/005-site-release-preview.sql','utf8');
test('005 Preview release migration is additive and idempotent; existing site/traffic preserved byte-for-byte',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(readFileSync('infra/001-foundation.sql','utf8'));
  db.exec("INSERT INTO site_versions VALUES(1,'{\"fields\":{},\"products\":[]}'); INSERT INTO traffic VALUES(1,'fixture',2)");
  const capture=()=>({versions:db.prepare('SELECT * FROM site_versions').all(),traffic:db.prepare('SELECT * FROM traffic').all(),automation:db.prepare('SELECT * FROM automation_state').all()});
  const original=capture();
  const before=db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  db.exec(sql);
  const first=db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  for(const existing of before)assert.deepEqual(first.find(x=>x.name===existing.name),existing);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM site_release_requests').get().n,0);
  assert.deepEqual(capture(),original);
  db.exec(sql);
  assert.deepEqual(db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all(),first);
  assert.deepEqual(capture(),original);
 }finally{db.close();}
});
