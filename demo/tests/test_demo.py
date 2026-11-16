import sys, json, hashlib
from pathlib import Path
from collections import Counter
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'backend'));sys.path.insert(0,str(ROOT/'scripts'))
from app import service as s
from app.main import app
from fastapi.testclient import TestClient
from generate import generate
client=TestClient(app)
def test_counts_and_scene_integrity():
 counts=Counter(e['type'] for e in s.ENT.values())
 assert counts==dict(Building=8,PropertyUnit=20,UndergroundSpace=4,DefenseEngineering=3,Organization=5,Person=4,Facility=6,BusinessEvent=10)
 assert all(r['source'] in s.ENT and r['target'] in s.ENT for r in s.REL)
 scene=json.loads((ROOT/'data/generated/scene.json').read_text())
 assert len(scene['objects'])==12
 assert scene['dataset_version']==s.DATA['dataset_version']
def test_assets_are_rights_not_management():
 assert s.assets('DEMO-E01')['owned_unit_ids']==['DEMO-U001','DEMO-U009','DEMO-U017']
 assert s.assets('DEMO-E02')['owned_unit_ids']==['DEMO-U002']
def test_shared_space_and_standalone():
 ids=[e['id'] for e in s.trace('DEMO-B01')['related_entities']]
 assert len(ids)==len(set(ids)) and 'DEMO-S01' in ids and 'DEMO-P01' in ids
 assert not s.linked('DEMO-S04','hasUnderground',True)
 assert s.linked('DEMO-P03','occupiesSpace')==['DEMO-S04']
def test_missing_is_not_illegality():
 d=s.trace('DEMO-B03');assert not any(e['type']=='DefenseEngineering' for e in d['related_entities'])
 assert {x['rule_id'] for x in d['findings']}=={'R03','R05'}
 assert '不代表现实中未办理' in d['findings'][1]['text']
def test_affiliation_is_explicit():
 assert s.linked('DEMO-H01','affiliatedWith')==['DEMO-E01']
 assert s.linked('DEMO-H02','affiliatedWith')==[]
 assert len(s.search('王磊','Person'))==2
def test_evidence_and_facility_findings():
 d=s.trace('DEMO-B01');ev={e['id'] for e in d['evidence']}
 assert all(set(f['evidence_ids'])<=ev for f in d['findings'])
 assert any(f['rule_id']=='R04' for f in d['findings'])
def test_api_read_only_and_version():
 assert client.get('/api/subjects/DEMO-E01/assets').status_code==200
 assert client.get('/api/buildings/DEMO-NOTFOUND/trace').status_code==404
 assert client.post('/api/subjects/DEMO-E01/assets',json={}).status_code==405
 assert client.post('/api/ai/query',json={'question':'查询','dataset_version':'old'}).status_code==409
 assert client.post('/api/ai/query',json={'question':''}).status_code==422
def test_repeatability():
 before=hashlib.sha256((ROOT/'data/demo-source.json').read_bytes()).hexdigest();generate()
 assert hashlib.sha256((ROOT/'data/demo-source.json').read_bytes()).hexdigest()==before

def test_ai_missing_credentials_does_not_fake_answer(monkeypatch):
 import asyncio
 from app.agent import query,AIError
 monkeypatch.delenv('MINIMAX_API_KEY',raising=False)
 import pytest
 with pytest.raises(AIError,match='尚未配置'):asyncio.run(query('查询当前企业','DEMO-E01'))

def test_ai_rejects_silent_model_replacement(monkeypatch):
 import asyncio,pytest
 from app.agent import query,AIError
 monkeypatch.setenv('MINIMAX_API_KEY','test-placeholder')
 monkeypatch.setenv('MINIMAX_MODEL','other-model')
 with pytest.raises(AIError,match='仅使用'):asyncio.run(query('查询','DEMO-B01'))

def test_ai_invalid_context_does_not_call_provider():
 import asyncio,pytest
 from app.agent import query
 with pytest.raises(ValueError,match='不存在'):asyncio.run(query('查询','DEMO-UNKNOWN'))

def test_maintenance_record_does_not_replace_approval_record():
 d=s.trace('DEMO-B06')
 assert any(f['rule_id']=='R03' and f['entity_id']=='DEMO-S03' for f in d['findings'])

def test_ai_chinese_context_keeps_evidence_and_role_boundaries():
 from app.presentation import chinese_context
 d=chinese_context(s.trace('DEMO-B06'))
 assert d['当前对象']['对象类型']=='建筑'
 assert '名下权属单元编号' not in d
 assert any(r['关系类型']=='位于' for r in d['关联关系'])
 assert d['证据索引'][0]['证据编号'].startswith('E:')

def test_ai_rejects_english_terms_and_mistyped_identifiers():
 from app.presentation import validate_answer
 import pytest
 def answer(text):return dict(facts=[{'text':text,'evidence_ids':['E:DEMO-B06']}],relations=[],gaps=[],suggestions=[])
 ev={'E:DEMO-B06':{}}
 for text in ['锦绣家园为 Building。','张明 hasRight 该房屋。','状态为 unknown。','由 REM-E04 管理。','owned_unit_ids 为空。']:
  with pytest.raises(ValueError):validate_answer(answer(text),ev)
 validate_answer(answer('锦绣家园共有8层，高24米。'),ev)
