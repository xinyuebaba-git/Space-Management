"""Bounded, deterministic entity resolution and relationship traversal."""
from collections import deque
import hashlib
import json
import re
from . import service as s

ALIASES={
 'DEMO-E01':['澄川公司','澄川城建'], 'DEMO-E02':['澄和物业'],
 'DEMO-E03':['远岚公司','远岚产业'], 'DEMO-E04':['安澜物业'], 'DEMO-E05':['新禾运营'],
}
RELATION_NAMES={'hasRight':'权利归属','locatedIn':'位于','hasUnderground':'关联地下空间','occupiesSpace':'占用空间','managedBy':'管理单位','usedBy':'使用单位','hasFacility':'设施','recordsFor':'记录对象','affiliatedWith':'任职关联','connectedTo':'空间连通'}

def resolve_entities(query):
 if not isinstance(query,str) or not query.strip() or len(query)>200:raise ValueError('实体名称或编号无效')
 query=query.strip()
 exact=[e for e in s.ENT.values() if query.casefold() in [e['id'].casefold(),e['name'].casefold()]]
 alias=[e for e in s.ENT.values() if query in ALIASES.get(e['id'],[])]
 candidates=exact or alias or [e for e in s.ENT.values() if query.casefold() in e['name'].casefold()]
 return dict(query=query,status='resolved' if len(candidates)==1 else 'ambiguous' if candidates else 'not_found',match_method='exact' if exact else 'alias' if alias else 'substring',candidates=candidates,evidence=evidence_for(candidates,[]))

def evidence_for(entities,relations):
 return [dict(id='E:'+e['id'],entity_id=e['id'],field='对象记录',value={k:v for k,v in e.items() if k!='geometry'},source_ref=e['source_ref']) for e in entities]+[dict(id=r['id'],entity_id=r['source'],field=r['relation'],value=r['target'],source_ref=r['source_ref']) for r in relations]

def query_relationships(source_id,target_id,max_depth=3,max_paths=10,direction='both',relation_types=None):
 source=s.get(source_id);target=s.get(target_id)
 if type(max_depth) is not int or not 1<=max_depth<=6:raise ValueError('查询深度须为1至6跳')
 if type(max_paths) is not int or not 1<=max_paths<=20:raise ValueError('返回路径数须为1至20')
 if direction not in ['both','outgoing']:raise ValueError('查询方向无效')
 if relation_types is not None and (not isinstance(relation_types,list) or not relation_types or any(not isinstance(x,str) or x not in RELATION_NAMES for x in relation_types)):raise ValueError('关系类型无效')
 allowed=sorted(set(relation_types or RELATION_NAMES));relations=sorted([r for r in s.REL if r['relation'] in allowed],key=lambda r:r['id'])
 adjacency={id:[] for id in s.ENT}
 for r in relations:
  adjacency[r['source']].append((r['target'],r,'forward'))
  if direction=='both' and r['source']!=r['target']:adjacency[r['target']].append((r['source'],r,'reverse'))
 direct=[r for r in relations if (r['source']==source_id and r['target']==target_id) or (direction=='both' and r['target']==source_id and r['source']==target_id)] if source_id!=target_id else []
 paths=[];queue=deque([(source_id,[source_id],[])]);expanded=0;depth_boundary=False;budget_hit=False;paths_truncated=False
 if source_id==target_id:queue.clear()
 while queue:
  if expanded>=2000:budget_hit=True;break
  current,nodes,steps=queue.popleft();expanded+=1
  if len(steps)>=max_depth:
   depth_boundary|=any(other not in nodes for other,_,_ in adjacency[current]);continue
  for other,rel,traversal in adjacency[current]:
   if other in nodes:continue
   next_steps=steps+[dict(relation_id=rel['id'],source=rel['source'],target=rel['target'],relation=rel['relation'],traversal=traversal)]
   if other==target_id:
    paths.append(dict(id=f'PATH-{len(paths)+1}',node_ids=nodes+[other],steps=next_steps,hops=len(next_steps)))
    if len(paths)>max_paths:paths_truncated=True;break
   else:queue.append((other,nodes+[other],next_steps))
  if paths_truncated:break
 paths=paths[:max_paths]
 status='same_node' if source_id==target_id else 'direct' if direct else 'indirect' if paths else 'incomplete' if budget_hit else 'not_found_within_scope'
 scope=dict(max_depth=max_depth,max_paths=max_paths,direction=direction,relation_types=allowed,max_expansions=2000)
 query_id='Q:'+hashlib.sha256(json.dumps([source_id,target_id,scope,s.DATA['dataset_version']],sort_keys=True).encode()).hexdigest()[:16]
 selected_rel={r['id']:r for r in direct}
 for path in paths:
  for step in path['steps']:selected_rel[step['relation_id']]=next(r for r in relations if r['id']==step['relation_id'])
 entity_ids={source_id,target_id}|{id for p in paths for id in p['node_ids']};entities=[s.ENT[id] for id in sorted(entity_ids)]
 record=dict(id=query_id,entity_id=source_id,field='双节点关系查询',value=dict(source_id=source_id,target_id=target_id,status=status,scope=scope,search_complete_within_scope=not(budget_hit or paths_truncated)),source_ref='graph:'+s.DATA['dataset_version'])
 return dict(query_id=query_id,status=status,source=source,target=target,direct_relations=direct,paths=paths,scope=scope,search_complete_within_scope=not(budget_hit or paths_truncated),depth_limited=depth_boundary,paths_truncated=paths_truncated,budget_exhausted=budget_hit,expanded_states=expanded,related_entities=entities,evidence=evidence_for(entities,list(selected_rel.values()))+[record],dataset_version=s.DATA['dataset_version'])

def relation_sentence(r):
 a=s.get(r['source'])['name'];b=s.get(r['target'])['name']
 templates={'hasRight':f'{a}是{b}的权利人。','affiliatedWith':f'{a}与{b}存在任职关联。','locatedIn':f'{a}位于{b}。','hasUnderground':f'{a}关联的地下空间为{b}。','occupiesSpace':f'{a}占用{b}。','managedBy':f'{a}由{b}管理。','usedBy':f'{a}由{b}使用。','hasFacility':f'{a}配有{b}。','recordsFor':f'{a}对应的对象为{b}。','connectedTo':f'{a}与{b}存在空间连通记录。'}
 return templates[r['relation']]

def determined_answer(result):
 refs=[result['query_id']];a=result['source']['name'];b=result['target']['name'];status=result['status'];facts=[];relations=[]
 if status=='direct':
  facts=[dict(text=relation_sentence(r),evidence_ids=[r['id']]+refs) for r in result['direct_relations']]
  kinds={r['relation'] for r in result['direct_relations']}
  if 'affiliatedWith' in kinds:relations.append(dict(text='任职关联说明人员与单位之间存在业务联系，不表示个人资产归单位所有；具体职务和任职时间仍需依据补充资料核实。',evidence_ids=[r['id'] for r in result['direct_relations'] if r['relation']=='affiliatedWith']+refs))
  if kinds & {'managedBy','usedBy'}:relations.append(dict(text='管理或使用关系不等同于所有权，权利归属应另行依据登记单元的权属记录确认。',evidence_ids=[r['id'] for r in result['direct_relations']]+refs))
  if 'connectedTo' in kinds:relations.append(dict(text='空间连通记录只说明两个空间在图谱中相连，不表示共同所有或共同使用。',evidence_ids=[r['id'] for r in result['direct_relations'] if r['relation']=='connectedTo']+refs))
 elif status=='indirect':facts=[dict(text=f'在本次查询范围内，{a}与{b}没有直接关系记录，但存在间接关联路径。',evidence_ids=refs)]
 elif status=='same_node':facts=[dict(text=f'两端解析为同一对象：{a}，无需通过其他节点连接。',evidence_ids=refs)]
 elif status=='not_found_within_scope':facts=[dict(text=f'在最多{result["scope"]["max_depth"]}跳的本次查询范围内，未找到{a}与{b}之间的关联路径；不能据此认定现实中没有关系。',evidence_ids=refs)]
 else:facts=[dict(text='本次关系查询达到遍历数量上限，结果不完整，不能据此判断双方没有关系。',evidence_ids=refs)]
 for path in [p for p in result['paths'] if p['hops']>1][:2]:
  names='、'.join(s.get(id)['name'] for id in path['node_ids'][1:-1]);relations.append(dict(text=f'双方可通过{names}形成{path["hops"]}跳间接关联。该路径仅说明图谱中的关联，不自动构成任职、共有或所有权认定。',evidence_ids=[step['relation_id'] for step in path['steps']]+refs))
 if result['paths_truncated'] or result['budget_exhausted']:relations.append(dict(text='本次返回的路径未全部列尽，请缩小查询范围或调整上限后继续核查。',evidence_ids=refs))
 return dict(facts=facts,relations=relations)

# Explicit entity mentions and established aliases are used before any model inference.
def relation_request(question,context_id=None):
 if not re.search(r'关系|联系|关联|任职|路径|什么人|身份|职务|员工|工作|股东|法定代表|担任|隶属|属于|认识|持有|拥有|权利人|管理|使用|连通',question):return None
 candidates=[]
 for e in s.ENT.values():
  for term in [e['id'],e['name']]+ALIASES.get(e['id'],[]):
   for match in re.finditer(re.escape(term),question):candidates.append((match.start(),match.end(),term))
 spans=[]
 for start,end,term in sorted(set(candidates),key=lambda x:(-(x[1]-x[0]),x[0])):
  if not any(start<right and end>left for left,right,_ in spans):spans.append((start,end,term))
 spans.sort()
 pair=None
 match=re.search(r'^\s*(.+?)(?:和|与|跟)(.+?)(?:之间)?(?:的关系|是什么关系|有什么关系|有何关系|有什么联系|有何联系|有.*?关联|之间的关联|关系|联系|关联|路径)[？?。\s]*$',question)
 if len(spans)==2:pair=(spans[0][2],spans[1][2])
 elif match:pair=(match.group(1).strip(),match.group(2).strip())
 if not pair:return None
 if len(spans)<2 and re.match(r'汇总|概括|总结|说明|解释|有哪些',question):return None
 resolved=[]
 for name in pair:
  if context_id and name in ['当前对象','这个对象','该公司','这家公司','当前公司','他','她']:
   e=s.get(context_id)
   if name in ['他','她'] and e['type']!='Person':return None
   if '公司' in name and e['type']!='Organization':return None
   resolved.append(resolve_entities(context_id))
  else:resolved.append(resolve_entities(name))
 return resolved
