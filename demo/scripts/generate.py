"""Deterministic synthetic fixture: one source for RDF and scene geometry."""
import json, random
from pathlib import Path
from rdflib import Graph, Namespace, RDF, RDFS, OWL, Literal
from walking_network import generate_network
ROOT=Path(__file__).resolve().parents[1]; VERSION='demo-20261113-v2'; N=Namespace('urn:spatial:')

def generate():
 rng=random.Random(20261113); entities=[]; relations=[]
 def entity(id,type,name,**kw):
  item=dict(id='DEMO-'+id,type=type,name=name,synthetic=True,dataset_version=VERSION,source_ref='fixture:'+id,**kw); entities.append(item); return item
 def edge(a,rel,b): relations.append(dict(id=f'REL-{len(relations)+1:03}',source='DEMO-'+a,relation=rel,target='DEMO-'+b,source_ref=f'fixture:relation:{len(relations)+1}'))
 names=['澄川城市建设发展有限公司','澄和物业服务有限公司','远岚产业投资有限公司','安澜物业管理有限公司','新禾空间运营有限公司']
 buildings=['交通大厦','人才公寓','科创中心','市民服务中心','城投大厦','锦绣家园','创业大厦','便民服务中心']
 space_names=['交通大厦与人才公寓地下车库','科创中心地下车库','锦绣家园地下车库','和平广场地下空间']
 project_names=['交通大厦与人才公寓结建防护工程','锦绣家园结建防护工程','和平广场单建防护工程']
 for i,name in enumerate(names,1): entity(f'E{i:02}','Organization',name,模拟主体编号=f'DEMO-ORG-{i:03}')
 for i in range(1,5): entity(f'H{i:02}','Person',['张明','李芳','王磊','王磊'][i-1])
 for i in range(1,9):
  floors=rng.randint(8,18); x=((i-1)%4)*36-54; z=((i-1)//4)*48-24
  entity(f'B{i:02}','Building',buildings[i-1],楼层=floors,高度=floors*3,geometry=dict(position=[x,floors*1.5,z],size=[20,floors*3,17]))
 for i in range(1,21):
  place=f'B{(i+1)//2:02}' if i<=16 else f'S{i-16:02}'
  unit_name=f'{buildings[(i-1)//2]}{(i%2)+2}层{((i%2)+2)*100+1}室' if i<=16 else space_names[i-17]+'权属单元'
  entity(f'U{i:03}','PropertyUnit',unit_name,模拟单元号=f'DEMO-U{i:03}',登记状态='已登记（模拟）',用途='办公' if i<=16 else '地下空间',面积=rng.randint(80,200) if i<=16 else 1500,层位=(i%2)+2 if i<=16 else -1)
  edge(f'U{i:03}','locatedIn',place)
  owner='E01' if i in [1,9,17] else 'E02' if i==2 else f'H{(i%4)+1:02}' if i<=16 else 'E03'
  edge(owner,'hasRight',f'U{i:03}')
 spaces=[([-36,-5,-24],[57,7,24]),([18,-5,-24],[26,7,24]),([-18,-5,24],[27,7,25]),([72,-5,27],[25,7,25])]
 for i,(pos,size) in enumerate(spaces,1): entity(f'S{i:02}','UndergroundSpace',space_names[i-1],面积=1500,层位=-1,geometry=dict(position=pos,size=size))
 for b,s in [('B01','S01'),('B02','S01'),('B03','S02'),('B06','S03')]: edge(b,'hasUnderground',s)
 for i,s in enumerate([1,3,4],1):
  entity(f'P{i:02}','DefenseEngineering',project_names[i-1],模拟工程号=f'DEMO-P{i:02}',类别='结建' if i<3 else '单建',防护等级='模拟等级（非认定）',平时用途='停车与储存（模拟）',战时用途='人员掩蔽（模拟）')
  edge(f'P{i:02}','occupiesSpace',f'S{s:02}');edge(f'P{i:02}','managedBy',f'E{[2,4,5][i-1]:02}');edge(f'P{i:02}','usedBy','E05')
  for j in range(2):
   k=(i-1)*2+j+1; status='异常' if k==2 else 'unknown' if k==4 else '正常'
   entity(f'F{k:02}','Facility',project_names[i-1]+['1号防护门','送排风机组'][j],记录状态=status,状态记录时间='2026-11-01',未知原因='样例未提供检测结果' if status=='unknown' else None);edge(f'P{i:02}','hasFacility',f'F{k:02}')
 targets=['U001','U009','U017','P01','P01','P02','U019','P03','U020','P03']
 for i,target in enumerate(targets,1):
  typ='维护' if i in [5,6,10] else '审批' if i in [4,8] else '登记'
  target_name=next(e['name'] for e in entities if e['id']=='DEMO-'+target)
  entity(f'EV{i:02}','BusinessEvent',target_name+{'登记':'权属登记记录','审批':'平时使用审批记录','维护':'设施维护巡检记录'}[typ],事件类型=typ,日期='2026-10-15',摘要=f'{target_name}的{typ}资料（模拟）');edge(f'EV{i:02}','recordsFor',target)
 edge('H01','affiliatedWith','E01');edge('S01','connectedTo','S03')
 ids={e['id'] for e in entities}; assert len(ids)==len(entities)
 assert all(r['source'] in ids and r['target'] in ids for r in relations)
 allowed={
  'hasRight':({'Person','Organization'},{'PropertyUnit'}),
  'locatedIn':({'PropertyUnit'},{'Building','UndergroundSpace'}),
  'hasUnderground':({'Building'},{'UndergroundSpace'}),
  'occupiesSpace':({'DefenseEngineering'},{'UndergroundSpace'}),
  'managedBy':({'UndergroundSpace','DefenseEngineering'},{'Organization'}),
  'usedBy':({'UndergroundSpace','DefenseEngineering'},{'Organization'}),
  'hasFacility':({'DefenseEngineering'},{'Facility'}),
  'recordsFor':({'BusinessEvent'},{'PropertyUnit','UndergroundSpace','DefenseEngineering'}),
  'affiliatedWith':({'Person'},{'Organization'}),
  'connectedTo':({'UndergroundSpace'},{'UndergroundSpace'})}
 by_id={e['id']:e for e in entities}
 for r in relations:
  source_types,target_types=allowed[r['relation']]
  assert by_id[r['source']]['type'] in source_types and by_id[r['target']]['type'] in target_types
 data=dict(district_name='城南片区',dataset_version=VERSION,synthetic=True,seed=20261113,reference_date='2026-11-13',entities=entities,relations=relations,walking_network=generate_network(entities,relations))
 (ROOT/'data/generated').mkdir(parents=True,exist_ok=True)
 (ROOT/'data/demo-source.json').write_text(json.dumps(data,ensure_ascii=False,indent=2))
 g=Graph();g.bind('sg',N); ontology=Graph();ontology.bind('sg',N)
 for typ in sorted({e['type'] for e in entities}): ontology.add((N[typ],RDF.type,OWL.Class))
 for rel in sorted({r['relation'] for r in relations}): ontology.add((N[rel],RDF.type,OWL.ObjectProperty))
 for field in sorted({k for e in entities for k in e if k!='geometry'}):ontology.add((N[field],RDF.type,OWL.DatatypeProperty))
 for e in entities:
  g.add((N[e['id']],RDF.type,N[e['type']]));g.add((N[e['id']],RDFS.label,Literal(e['name'])))
  for k,v in e.items():
   if k not in ['geometry'] and v is not None:g.add((N[e['id']],N[k],Literal(v)))
 for r in relations:g.add((N[r['source']],N[r['relation']],N[r['target']]))
 g.serialize(ROOT/'data/generated/instances.ttl',format='turtle');ontology.serialize(ROOT/'data/ontology.ttl',format='turtle')
 (ROOT/'data/generated/scene.json').write_text(json.dumps(dict(dataset_version=VERSION,objects=[e for e in entities if 'geometry' in e]),ensure_ascii=False,indent=2))
 return data
if __name__=='__main__': print('Generated',len(generate()['entities']),'synthetic entities')
