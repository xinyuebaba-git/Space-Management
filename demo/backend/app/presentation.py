"""Chinese business vocabulary at the model boundary; IDs stay in citations."""
import re
TERMS = {
 'Building':'建筑','Organization':'单位','Person':'自然人','PropertyUnit':'不动产单元',
 'UndergroundSpace':'地下空间','DefenseEngineering':'防护工程','Facility':'设施','BusinessEvent':'业务记录',
 'hasRight':'享有权利','locatedIn':'位于','hasUnderground':'关联地下空间','occupiesSpace':'占用空间',
 'managedBy':'由其管理','usedBy':'由其使用','hasFacility':'配有设施','recordsFor':'记录对应对象',
 'affiliatedWith':'任职关联','connectedTo':'空间连通','unknown':'待核实','direct':'直接关系','indirect':'间接关联','same_node':'同一对象','not_found_within_scope':'查询范围内未找到','incomplete':'查询未完成','forward':'按记录方向','reverse':'逆向遍历','both':'双向遍历','outgoing':'沿记录方向',
}
KEYS={'entity':'当前对象','related_entities':'关联对象','relations':'关联关系','findings':'核查提示',
 'owned_unit_ids':'名下权属单元编号','dataset_version':'数据版本','name':'名称','type':'对象类型',
 'source':'起点对象','target':'终点对象','relation':'关系类型','entity_id':'对象编号',
 'status':'查询状态','scope':'查询范围','direct_relations':'直接关系','paths':'关联路径','steps':'路径关系','node_ids':'路径节点编号','hops':'跳数','traversal':'遍历方向','max_depth':'最大跳数','max_paths':'最大路径数','search_complete_within_scope':'查询范围内是否完整','paths_truncated':'路径是否截断','budget_exhausted':'遍历额度是否耗尽','depth_limited':'是否达到深度边界','rule_id':'规则编号','text':'提示内容','field':'依据字段','value':'记录内容'}
def chinese_context(value):
 if isinstance(value,list): return [chinese_context(v) for v in value]
 if isinstance(value,str): return TERMS.get(value,value)
 if not isinstance(value,dict): return value
 result={}
 for key,v in value.items():
  if key in ['geometry','synthetic','source_ref','missing_fields']: continue
  if key=='owned_unit_ids' and value.get('entity',{}).get('type') not in ['Organization','Person']: continue
  if key=='evidence':
   result['证据索引']=[{'证据编号':e['id'],'对象编号':e['entity_id'],'依据字段':TERMS.get(e['field'],e['field'])} for e in v]
  else: result[KEYS.get(key,key)]=chinese_context(v)
 return result

def validate_answer(result,evidence):
 if not isinstance(result,dict) or set(result)!={'facts','relations','gaps','suggestions'}: raise ValueError('回答结构错误')
 for items in result.values():
  if not isinstance(items,list): raise ValueError('回答分组错误')
  for item in items:
   if not isinstance(item,dict) or not isinstance(item.get('text'),str) or not item['text'].strip(): raise ValueError('缺少正文')
   if re.search(r'[A-Za-z_]{3,}',item['text']): raise ValueError('正文须使用自然中文，不展示英文术语、内部编号或数据版本')
   ids=item.get('evidence_ids')
   if not isinstance(ids,list) or not ids or not all(isinstance(x,str) and x in evidence for x in ids): raise ValueError('证据引用错误')


def validate_relationship_interpretation(result,query):
 """Reject unsupported negative conclusions; program supplies the positive factual clauses."""
 if query['status'] not in ['direct','indirect']:return
 text='。'.join(item['text'] for key in ['facts','relations','gaps','suggestions'] for item in result[key])
 if any(query[k]['type']=='Organization' for k in ['source','target']) and re.search(r'两人|两个人',text):raise ValueError('双方包含单位，请用双方或两者，不要将单位称为两人')
 # Missing attributes of an existing relation are valid; only reject actual absence claims.
 boundary=r'(?=[。；，,]|$)'
 negatives=[
  r'(?:未提供|未记录|未查到|未找到|没有|不存在|无法确认)[^。；，,]{0,22}(?:任职关联|任职关系|直接关系|关联路径|双方关系|两者关系)(?:的)?(?:相关)?(?:记录|资料)?'+boundary,
  r'(?:任职关联|任职关系|双方关系|两者关系)(?:的)?(?:相关)?(?:记录|资料)?(?:均|都|仍|尚)?(?:未提供|未记录|没有记录|不存在|无法确认)(?:记录|资料)?'+boundary,
  r'任职[^。；]{0,22}关系均未提供',
  r'(?:双方|两者|二者|两人)[^。；]{0,10}(?:没有|不存在|无|未发现)[^。；]{0,10}(?:关系|关联|联系)'+boundary,
  r'名下[^。；]{0,18}(?:不动产|资产|单元)[^。；]{0,12}(?:未提供|未记录)(?:记录|资料)?'+boundary,
 ]
 # An indirect result legitimately states no *direct* relation; direct results cannot.
 if query['status']=='indirect':negatives[0]=negatives[0].replace('|直接关系','')
 if any(re.search(pattern,text) for pattern in negatives):raise ValueError('已有确定的关系路径，不能否认关系或把未查询的其他资产判定为资料缺失；请根据双节点关系工具结果重写')


def relation_supplement(result,evidence,query):
 """Validate optional model items separately from the authoritative graph facts."""
 if not isinstance(result,dict) or not {'gaps','suggestions'}<=set(result):raise ValueError('模型补充说明结构不完整')
 valid={'gaps':[],'suggestions':[]};rejected=[]
 for group in valid:
  items=result.get(group,[])
  if not isinstance(items,list):rejected.append({'group':group,'reason':'分组不是列表'});continue
  for item in items:
   candidate=dict(facts=[],relations=[],gaps=[],suggestions=[]);candidate[group]=[item]
   try:
    validate_answer(candidate,evidence)
    validate_relationship_interpretation(candidate,query)
    valid[group].append(item)
   except (ValueError,TypeError,KeyError) as exc:
    rejected.append({'group':group,'reason':str(exc)})
 return valid,rejected
