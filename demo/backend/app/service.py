import json
from pathlib import Path
from rdflib import Graph, Namespace
from rdflib.plugins.sparql import prepareQuery
ROOT=Path(__file__).resolve().parents[2]; N=Namespace('urn:spatial:')
DATA=json.loads((ROOT/'data/demo-source.json').read_text()); ENT={e['id']:e for e in DATA['entities']}; REL=DATA['relations']
G=Graph().parse(ROOT/'data/generated/instances.ttl',format='turtle')
RIGHTS=prepareQuery('SELECT DISTINCT ?unit WHERE { ?subject sg:hasRight ?unit }',initNs={'sg':N})
def get(id):
 if id not in ENT: raise ValueError('对象不存在')
 return ENT[id]
def linked(id,relation,reverse=False):
 return [r['source'] if reverse else r['target'] for r in REL if r['relation']==relation and r['target' if reverse else 'source']==id]
def search(keyword='',type=None):
 return [e for e in ENT.values() if (not type or e['type']==type) and (keyword.casefold() in (e['name']+' '+e['id']).casefold())]
def assets(id):
 e=get(id)
 if e['type'] not in ['Organization','Person']:raise ValueError('请先选择企业或自然人')
 units=[str(row.unit).removeprefix(str(N)) for row in G.query(RIGHTS,initBindings={'subject':N[id]})]
 return bundle(id,units,expand=True,owned=units)
def trace(id):
 get(id); return bundle(id,[id],expand=True)
def bundle(root,seeds,expand=False,owned=None):
 ids=set(seeds)|{root}
 # Expand spatial tree, then roles/facilities/events. Do not recurse through role subjects into their other assets.
 frontier=list(seeds)
 while frontier:
  i=frontier.pop(); e=get(i); targets=[]
  if e['type']=='PropertyUnit': targets+=linked(i,'locatedIn')
  if e['type']=='Building': targets+=linked(i,'hasUnderground')+linked(i,'locatedIn',True)
  if e['type']=='UndergroundSpace': targets+=linked(i,'occupiesSpace',True)+linked(i,'locatedIn',True)+linked(i,'connectedTo')+linked(i,'connectedTo',True)
  if e['type']=='DefenseEngineering': targets+=linked(i,'occupiesSpace')+linked(i,'hasFacility')
  for t in targets:
   if t not in ids: ids.add(t);frontier.append(t)
 for i in list(ids):
  ids.update(linked(i,'hasRight',True));ids.update(linked(i,'managedBy'));ids.update(linked(i,'usedBy'));ids.update(linked(i,'recordsFor',True))
 if get(root)['type']=='Person':ids.update(linked(root,'affiliatedWith'))
 relations=[r for r in REL if r['source'] in ids and r['target'] in ids]
 entities=[ENT[i] for i in sorted(ids)]
 evidence=[dict(id='E:'+e['id'],entity_id=e['id'],field='对象记录',value={k:v for k,v in e.items() if k!='geometry'},source_ref=e['source_ref']) for e in entities]
 evidence += [dict(id=r['id'],entity_id=r['source'],field=r['relation'],value=r['target'],source_ref=r['source_ref']) for r in relations]
 findings=[]
 def finding(rule,e,text):findings.append(dict(rule_id=rule,entity_id=e['id'],text=text,evidence_ids=['E:'+e['id']]))
 for e in entities:
  if e['type']=='Facility' and e['记录状态'] in ['异常','unknown']:finding('R04',e,'模拟记录为异常，建议核查该设施。' if e['记录状态']=='异常' else '尚无状态结果，建议补充核实。')
  if e['type']=='UndergroundSpace':
   eng=linked(e['id'],'occupiesSpace',True)
   if not linked(e['id'],'managedBy') and not any(linked(x,'managedBy') for x in eng):finding('R05',e,'模拟数据未提供管理单位，建议核实管理资料。')
   if not any(ENT[x].get('事件类型')=='审批' for obj in [e['id']]+eng for x in linked(obj,'recordsFor',True)):finding('R03',e,'模拟数据未提供对应审批记录；不代表现实中未办理。')
 return dict(entity=get(root),related_entities=entities,relations=relations,evidence=evidence,findings=findings,missing_fields=findings,dataset_version=DATA['dataset_version'],owned_unit_ids=sorted(owned or []))
