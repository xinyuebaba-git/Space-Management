import json, os, re, asyncio
from typing import TypedDict
from dotenv import load_dotenv
from openai import AsyncOpenAI, APIError
from langgraph.graph import StateGraph, START, END
from . import service as s
from .presentation import chinese_context, validate_answer, validate_relationship_interpretation, relation_supplement
from .relationships import resolve_entities, query_relationships, relation_request, determined_answer, evidence_for, RELATION_NAMES
load_dotenv(s.ROOT/'.env')
class State(TypedDict, total=False):
 question:str
 context_id:str|None
 result:dict
TOOLS={
 'resolve_entities':(resolve_entities,{'query':{'type':'string','description':'实体名称、明确简称或编号；同名返回候选，不自动猜测'}},['query']),
 'query_relationships':(query_relationships,{
  'source_id':{'type':'string'},'target_id':{'type':'string'},
  'max_depth':{'type':'integer','minimum':1,'maximum':6},
  'max_paths':{'type':'integer','minimum':1,'maximum':20},
  'direction':{'type':'string','enum':['both','outgoing']},
  'relation_types':{'type':'array','items':{'type':'string','enum':list(RELATION_NAMES)},'minItems':1}},['source_id','target_id']),
 'search_entities':(lambda keyword,type=None:[e for e in (s.search(keyword) or resolve_entities(keyword)['candidates']) if not type or e['type']==type],{'keyword':{'type':'string'},'type':{'type':'string'}},['keyword']),
 'list_owned_units':(s.assets,{'id':{'type':'string'}},['id']),
 'trace_property_unit':(s.trace,{'id':{'type':'string'}},['id']),
 'trace_building':(s.trace,{'id':{'type':'string'}},['id']),
 'inspect_engineering':(s.trace,{'id':{'type':'string'}},['id']),
 'evaluate_findings':(lambda id:s.trace(id)['findings'],{'id':{'type':'string'}},['id']),
}
DEFINITIONS=[dict(type='function',function=dict(name=n,description=({'query_relationships':'确定性查询两个已确认节点的直接关系及限定深度间接路径，返回真实方向、证据、查询范围和完整性。两节点关系问题必须使用该工具。','resolve_entities':'根据名称、简称或编号解析实体；有重名必须让用户确认。'}.get(n,'只读查询模拟图谱。'+n)),parameters=dict(type='object',properties=p,required=r,additionalProperties=False))) for n,(_,p,r) in TOOLS.items()]
class AIError(Exception):pass
async def run(state):
 question=state['question'];ctx=state.get('context_id'); evidence={};seen=set();trace=[]; usage=[]; repairs=0
 compact=chinese_context
 def collect(v):
  if isinstance(v,dict):
   for e in v.get('evidence',[]):evidence[e['id']]=e
   if isinstance(v.get('entity'),dict):seen.add(v['entity']['id'])
   for e in v.get('related_entities',[]):seen.add(e['id'])
  elif isinstance(v,list):
   for e in v:
    if isinstance(e,dict) and e.get('id') in s.ENT:seen.add(e['id']);evidence['E:'+e['id']]=dict(id='E:'+e['id'],entity_id=e['id'],field='对象记录',value=e,source_ref=e['source_ref'])
 initial=None;relation_result=None
 resolved=relation_request(question,ctx)
 if resolved:
  for resolution in resolved:trace.append(dict(tool='resolve_entities',args={'query':resolution['query']},status=resolution['status']))
  if any(r['status']!='resolved' for r in resolved):
   candidates={e['id']:e for r in resolved for e in r['candidates']}
   ev=evidence_for(list(candidates.values()),[])
   # A resolution receipt supports missing/ambiguous endpoint messages, not a relationship claim.
   receipt=dict(id='Q:entity-resolution',entity_id=ctx or next(iter(candidates),None),field='实体解析',value=resolved,source_ref='graph:'+s.DATA['dataset_version']);ev.append(receipt)
   messages=[]
   for r in resolved:
    if r['status']=='ambiguous':messages.append(f'“{r["query"]}”对应{len(r["candidates"])}个候选对象，请使用完整名称或明确编号选择，暂不判断双方关系。')
    elif r['status']=='not_found':messages.append(f'未找到“{r["query"]}”对应的对象，请补充准确名称或编号，暂不判断双方关系。')
   return {'result':dict(facts=[],relations=[],gaps=[dict(text=text,evidence_ids=[receipt['id']]) for text in messages],suggestions=[],evidence=ev,tool_trace=trace,usage=[],model=None,generation_mode='clarification',original_question=question,entity_resolution=resolved,context_id=ctx,dataset_version=s.DATA['dataset_version'])}
  source_id=resolved[0]['candidates'][0]['id'];target_id=resolved[1]['candidates'][0]['id']
  relation_result=query_relationships(source_id,target_id)
  trace.append(dict(tool='query_relationships',args=dict(source_id=source_id,target_id=target_id),status='ok'))
  initial=relation_result;collect(initial)
 elif ctx:
  e=s.get(ctx); initial=s.assets(ctx) if e['type'] in ['Organization','Person'] else s.trace(ctx);collect(initial)
 def graph_result(warning,reason):
  return {'result':dict(**determined_answer(relation_result),gaps=[],suggestions=[],relation_query=relation_result,generation_mode='graph_only',notice=warning,model_status=reason,evidence=list(evidence.values()),tool_trace=trace,usage=usage,model=None,context_id=ctx,dataset_version=s.DATA['dataset_version'])}
 if not os.getenv('MINIMAX_API_KEY'):
  if relation_result:return graph_result('图谱关系查询已完成；未配置模型服务，暂不提供AI补充说明。','unconfigured')
  raise AIError('尚未配置模型密钥，请在本地 .env 配置。')
 if os.getenv('MINIMAX_MODEL','MiniMax-M3')!='MiniMax-M3':
  if relation_result:return graph_result('图谱关系查询已完成；模型配置不符，暂不提供AI补充说明。','unconfigured')
  raise AIError('本演示仅使用已确认的 MiniMax-M3。')
 prompt='''你是自然资源部门空间治理演示助手。所有业务数据均为模拟。只读查询与建议，仅链路一权属查询和链路三地下属性追溯。不支持修改或疏散导航。先使用工具取得数据再回答，不能编造实体。hasRight才是权属，管理与空间关联不是所有权。无记录仅为资料缺失，不推断违法、不判断工程安全或可用性。重名请列候选让用户选择。回答只能输出JSON对象，结构为 {"facts":[{"text":"事实","evidence_ids":["证据ID"]}],"relations":[同结构],"gaps":[同结构],"suggestions":[同结构]}。每项必须引用已取得的证据ID；无数据时数组可空。建议具体谨慎，说明需人工核实。不得泄露内部推理。'''
 prompt+='上下文已经包含当前对象的有效查询结果，不要重复展开相同对象。最多补充一轮必要查询，然后直接形成答案。每个部分最多3项，每项不超过120字。建议限定当前问题范围。未返回的关系只说未提供记录，不认定关系不存在。'
 prompt+='正文使用自然、简洁的中文业务语言，按中文语序组织完整句子。例如写“张明是锦绣家园201室的权利人”“该工程由安澜物业管理有限公司管理”。不得写主语加英文关系名的三元组句式。正文不出现英文类型、关系、字段、数据集版本或内部编号，使用对象完整中文名称，编号仅放evidence_ids数组。已有同名自然人需要区分时称王磊（第一位）或王磊（第二位），不捏造身份信息。楼栋是空间载体，其权属应通过登记单元说明；不得因为名下权属单元编号为空便认定楼栋缺少产权资料。任职不表示个人资产归企业所有，空间连通不表示共有或共用；不得仅凭企业名称中的建设二字推断其是建设单位。'
 if relation_result:
  prompt+='本问题已经由确定性双节点关系工具完成检索。涉及自然人与单位时称双方或两者，不要把单位称为两人。仅围绕这两个节点及已返回的路径解释，不重复查询公司资产，不用其他业务入口替代关系结果。关系存在性和路径结论由程序确定，禁止将有关系回答成未提供关系记录。具体职务与时间无字段时可说明未提供细节，但不能否认已存在的任职关联。已确认的关系查询：'+json.dumps(compact(relation_result),ensure_ascii=False)
 messages=[dict(role='system',content=prompt),dict(role='user',content=question+'\n当前选中对象：'+str(ctx)+'\n已确认上下文：'+json.dumps(compact(initial),ensure_ascii=False))]
 client=AsyncOpenAI(api_key=os.environ['MINIMAX_API_KEY'],base_url=os.getenv('MINIMAX_BASE_URL','https://api.minimaxi.com/v1'),timeout=float(os.getenv('MINIMAX_TIMEOUT_SECONDS','60')),max_retries=0)
 try:
  for turn in range(6):
   response=await client.chat.completions.create(model='MiniMax-M3',messages=messages,tools=DEFINITIONS,tool_choice='none' if relation_result or turn>=2 or len(trace)>=10 else 'auto',max_completion_tokens=int(os.getenv('MINIMAX_MAX_COMPLETION_TOKENS','6000')),extra_body={'reasoning_split':True})
   usage.append(response.usage.model_dump() if response.usage else {})
   msg=response.choices[0].message;messages.append(msg.model_dump(exclude_none=True))
   if msg.tool_calls:
    for call in msg.tool_calls:
     if len(trace)>=12:
      messages.append(dict(role='tool',tool_call_id=call.id,content=json.dumps({'error':'工具额度已用完，请依据已有事实生成结果'})));continue
     name=call.function.name
     try:
      if name not in TOOLS:raise ValueError('不允许的工具')
      args=json.loads(call.function.arguments);fn,props,required=TOOLS[name]
      if not isinstance(args,dict) or set(args)-set(props) or not set(required)<=set(args):raise ValueError('参数格式错误')
      for key,value in args.items():
       spec=props[key];kind=spec['type']
       if kind=='string' and (not isinstance(value,str) or len(value)>200):raise ValueError('字符串参数无效')
       if kind=='integer' and (type(value) is not int or not spec.get('minimum',value)<=value<=spec.get('maximum',value)):raise ValueError('数值参数无效')
       if kind=='array' and (not isinstance(value,list) or not value or any(x not in spec['items']['enum'] for x in value)):raise ValueError('列表参数无效')
       if 'enum' in spec and value not in spec['enum']:raise ValueError('参数取值无效')
      value=fn(**args)
      if name=='query_relationships':relation_result=value
      collect(value);trace.append(dict(tool=name,args=args,status='ok'))
      out=json.dumps(compact(value),ensure_ascii=False)
     except (ValueError,TypeError) as ex:out=json.dumps({'error':str(ex)},ensure_ascii=False);trace.append(dict(tool=name,status='error'))
     messages.append(dict(role='tool',tool_call_id=call.id,content=out))
    continue
   if response.choices[0].finish_reason=='length':
    if relation_result:return graph_result('图谱关系查询已完成；模型补充说明输出被截断，本次未展示。','truncated')
    raise AIError('模型输出达到长度上限，未形成完整建议，请重试。')
   content=msg.content or '';content=re.sub(r'<think>.*?</think>','',content,flags=re.S).strip();content=re.sub(r'^```(?:json)?\s*|\s*```$','',content)
   try:
    result=json.loads(content)
    rejected=[]
    if relation_result:
     supplementary,rejected=relation_supplement(result,evidence,relation_result)
     result=dict(**determined_answer(relation_result),**supplementary)
    else:validate_answer(result,evidence)
   except (ValueError,TypeError,KeyError) as validation_error:
    if repairs<1 and turn<5:
     repairs+=1
     messages.append(dict(role='user',content='具体校验问题：'+str(validation_error)+'。输出未通过中文表达、结构或证据校验。请用自然中文重写正文，删除所有英文术语、内部编号和数据版本，仅在evidence_ids中保留引用。仅修正一次，输出四个数组，每项引用真实证据。可用证据ID：'+json.dumps(list(evidence))));continue
    if relation_result:return graph_result('图谱关系查询已完成；模型补充说明格式未通过校验，本次未展示。','invalid')
    raise AIError('模型结果未通过中文表达、证据或结构校验，请重试。')
   if not trace and not initial:raise AIError('模型未取得数据，无法形成可核验建议。')
   if relation_result:result.update(determined_answer(relation_result))
   return {'result':dict(**result,notice='部分AI补充说明未通过校验，已隐藏；图谱确定的关系结果正常展示。' if rejected else None,model_status='partial' if rejected else 'complete',relation_query=relation_result,generation_mode='model_with_verified_relationships' if relation_result else 'model',evidence=list(evidence.values()),tool_trace=trace,usage=usage,model='MiniMax-M3',context_id=ctx,dataset_version=s.DATA['dataset_version'])}
  if relation_result:return graph_result('图谱关系查询已完成；模型补充说明未生成，本次仅展示确定的图谱结果。','incomplete')
  raise AIError('达到查询步骤上限，未生成完整结果。')
 except (APIError,asyncio.TimeoutError) as exc:
  if relation_result:return graph_result('图谱关系查询已完成；模型服务暂不可用，本次仅展示确定的图谱结果。','unavailable')
  raise
 finally:await client.close()
graph=StateGraph(State);graph.add_node('query_and_verify',run);graph.add_edge(START,'query_and_verify');graph.add_edge('query_and_verify',END);AGENT=graph.compile()
async def query(question,context_id):
 if context_id:s.get(context_id)
 try:return (await asyncio.wait_for(AGENT.ainvoke({'question':question,'context_id':context_id}),timeout=180))['result']
 except AIError:raise
 except asyncio.TimeoutError:raise AIError('模型查询超时，结构化查询仍可使用。')
 except Exception as e:
  code=getattr(e,'status_code',None)
  raise AIError(f'模型调用失败{f"（HTTP {code}）" if code else ""}，请检查服务连通、额度及配置。') from None
