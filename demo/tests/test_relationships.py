import asyncio
import json
from types import SimpleNamespace
import pytest
from app import service as s
from app.relationships import resolve_entities,query_relationships,relation_request,determined_answer
from app.presentation import validate_relationship_interpretation

def test_resolve_exact_alias_and_duplicate():
 assert resolve_entities('澄川公司')['candidates'][0]['id']=='DEMO-E01'
 assert resolve_entities('张明')['status']=='resolved'
 assert resolve_entities('王磊')['status']=='ambiguous'
 assert resolve_entities('不存在的公司')['status']=='not_found'
 assert resolve_entities('DEMO-H04')['candidates'][0]['id']=='DEMO-H04'

def test_direct_edge_evidence_and_reverse_direction():
 q=query_relationships('DEMO-H01','DEMO-E01')
 assert q['status']=='direct'
 assert q['direct_relations'][0]['id']=='REL-070'
 assert any(e['id']=='REL-070' for e in q['evidence'])
 reverse=query_relationships('DEMO-E01','DEMO-H01',max_depth=1)
 assert reverse['paths'][0]['steps'][0]['traversal']=='reverse'
 assert reverse['paths'][0]['steps'][0]['source']=='DEMO-H01'
 assert query_relationships('DEMO-E01','DEMO-H01',max_depth=1,direction='outgoing')['status']=='not_found_within_scope'

def test_simple_paths_scope_filters_and_cap():
 q=query_relationships('DEMO-H01','DEMO-B06',max_depth=2)
 assert q['status']=='indirect'
 assert q['paths'][0]['node_ids']==['DEMO-H01','DEMO-U012','DEMO-B06']
 assert all(len(p['node_ids'])==len(set(p['node_ids'])) for p in q['paths'])
 missing=query_relationships('DEMO-H01','DEMO-P03',max_depth=1)
 assert missing['status']=='not_found_within_scope' and missing['search_complete_within_scope'] and missing['depth_limited']
 filtered=query_relationships('DEMO-H01','DEMO-E01',relation_types=['hasRight'])
 assert filtered['status']=='not_found_within_scope'
 capped=query_relationships('DEMO-E01','DEMO-S01',max_depth=4,max_paths=1)
 assert capped['paths_truncated'] and not capped['search_complete_within_scope']
 assert len(capped['paths'])==1
 same=query_relationships('DEMO-H01','DEMO-H01')
 assert same['status']=='same_node' and same['paths']==[]

@pytest.mark.parametrize('kw',[{'max_depth':True},{'max_depth':0},{'max_depth':7},{'max_paths':21},{'direction':'sideways'},{'relation_types':['invalid']}])
def test_invalid_limits_rejected(kw):
 with pytest.raises(ValueError):query_relationships('DEMO-H01','DEMO-E01',**kw)

def test_relation_router_does_not_depend_on_selected_object():
 for context in ['DEMO-E01','DEMO-H01','DEMO-B06',None]:
  pair=relation_request('张明和澄川公司的关系',context)
  assert [r['candidates'][0]['id'] for r in pair]==['DEMO-H01','DEMO-E01']
 assert relation_request('王磊和澄川公司的关系')[0]['status']=='ambiguous'
 assert relation_request('张明和不存在的公司的关系')[1]['status']=='not_found'
 assert relation_request('汇总当前对象的权属与地下空间关联','DEMO-E01') is None
 assert relation_request('张明和当前对象的关系','DEMO-E01')[1]['candidates'][0]['id']=='DEMO-E01'

def test_factual_output_is_deterministic_and_negative_claim_rejected():
 q=query_relationships('DEMO-H01','DEMO-E01')
 assert determined_answer(q)['facts'][0]['text']=='张明与澄川城市建设发展有限公司存在任职关联。'
 bad=dict(facts=[],relations=[],gaps=[dict(text='张明与公司的任职关系未提供记录。')],suggestions=[])
 with pytest.raises(ValueError):validate_relationship_interpretation(bad,q)
 good=dict(facts=[],relations=[],gaps=[dict(text='未提供具体职务和任职时间。')],suggestions=[])
 validate_relationship_interpretation(good,q)

def test_clarification_never_calls_model(monkeypatch):
 from app import agent
 monkeypatch.setenv('MINIMAX_API_KEY','test-placeholder')
 monkeypatch.setattr(agent,'AsyncOpenAI',lambda **kw:pytest.fail('不能在同名未消歧时调用模型'))
 result=asyncio.run(agent.query('王磊和澄川公司的关系','DEMO-E01'))
 assert result['generation_mode']=='clarification'
 assert result['model'] is None
 assert len(result['entity_resolution'][0]['candidates'])==2

def test_pair_preflight_and_canonical_facts_replace_untrusted_model_facts(monkeypatch):
 from app import agent
 monkeypatch.setenv('MINIMAX_API_KEY','test-placeholder')
 calls=[]
 class Message:
  tool_calls=None
  content=json.dumps(dict(facts=[dict(text='这是模型自行组织的事实句。',evidence_ids=['REL-070'])],relations=[],gaps=[],suggestions=[]),ensure_ascii=False)
  def model_dump(self,**kw):return dict(role='assistant',content=self.content)
 class Fake:
  def __init__(self,**kw):self.chat=SimpleNamespace(completions=self)
  async def create(self,**kw):
   calls.append(kw)
   assert kw['tool_choice']=='none'
   assert 'REL-070' in kw['messages'][0]['content']
   return SimpleNamespace(choices=[SimpleNamespace(message=Message(),finish_reason='stop')],usage=None)
  async def close(self):pass
 monkeypatch.setattr(agent,'AsyncOpenAI',Fake)
 for ctx in ['DEMO-E01','DEMO-B06',None]:
  result=asyncio.run(agent.query('张明和澄川公司的关系',ctx))
  assert result['relation_query']['status']=='direct'
  assert result['facts'][0]['text']=='张明与澄川城市建设发展有限公司存在任职关联。'
  assert any(t['tool']=='query_relationships' for t in result['tool_trace'])
 assert len(calls)==3

def test_query_api_returns_scope_without_model():
 from fastapi.testclient import TestClient
 from app.main import app
 client=TestClient(app)
 response=client.post('/api/relationships/query',json=dict(source_id='DEMO-H01',target_id='DEMO-E01'))
 assert response.status_code==200
 assert response.json()['direct_relations'][0]['id']=='REL-070'
 assert response.json()['scope']['max_depth']==3
 assert client.post('/api/relationships/query',json=dict(source_id='DEMO-H01',target_id='DEMO-E01',max_depth=7)).status_code==422
 assert client.post('/api/relationships/query',json=dict(source_id='DEMO-NOTFOUND',target_id='DEMO-E01')).status_code==404

@pytest.mark.parametrize('text',[
 '任职关联记录未提供具体职务与任职起止时间。',
 '未提供任职关系的具体职务名称。',
 '任职关联记录未提供张明的具体职务名称，相应字段没有细节。',
 '任职关联记录未提供任职起止时间、是否在岗等时间与状态信息。',
])
def test_missing_role_details_are_not_rejected_as_missing_relation(text):
 q=query_relationships('DEMO-H01','DEMO-E01')
 validate_relationship_interpretation(dict(facts=[],relations=[],gaps=[dict(text=text)],suggestions=[]),q)

@pytest.mark.parametrize('text',[
 '未提供张明与公司的任职关系。',
 '张明与公司的任职关系未提供记录。',
 '双方不存在任何关联。',
])
def test_actual_denial_of_known_relation_still_rejected(text):
 q=query_relationships('DEMO-H01','DEMO-E01')
 with pytest.raises(ValueError):validate_relationship_interpretation(dict(facts=[],relations=[],gaps=[dict(text=text)],suggestions=[]),q)

@pytest.mark.parametrize('mode',['invalid_json','invalid_items','transport_error','truncated','missing_credentials'])
def test_model_failure_cannot_discard_confirmed_graph_facts(monkeypatch,mode):
 from app import agent
 from openai import APIConnectionError
 import httpx
 monkeypatch.setenv('MINIMAX_API_KEY','test-placeholder')
 if mode=='missing_credentials':monkeypatch.delenv('MINIMAX_API_KEY',raising=False)
 class Message:
  tool_calls=None
  content='not json' if mode=='invalid_json' else json.dumps(dict(facts=[],relations=[],gaps=[dict(text='双方不存在任何关联。',evidence_ids=['REL-070'])],suggestions=[]),ensure_ascii=False)
  def model_dump(self,**kw):return dict(role='assistant',content=self.content)
 class Fake:
  def __init__(self,**kw):self.chat=SimpleNamespace(completions=self)
  async def create(self,**kw):
   if mode=='transport_error':raise APIConnectionError(request=httpx.Request('POST','https://example.invalid'))
   return SimpleNamespace(choices=[SimpleNamespace(message=Message(),finish_reason='length' if mode=='truncated' else 'stop')],usage=None)
  async def close(self):pass
 monkeypatch.setattr(agent,'AsyncOpenAI',Fake)
 r=asyncio.run(agent.query('张明和澄川公司有什么关系','DEMO-E01'))
 assert r['facts'][0]['text']=='张明与澄川城市建设发展有限公司存在任职关联。'
 assert r['notice']
 assert r['generation_mode'] in ['graph_only','model_with_verified_relationships']
 assert r['gaps']==[]
 assert r['relation_query']['status']=='direct'
