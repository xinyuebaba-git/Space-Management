from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Literal
from . import service as s
from .agent import query, AIError
from .relationships import query_relationships
from .routing import nearest_shelter
app=FastAPI(title='空间治理图谱演示',docs_url=None,redoc_url=None)
@app.exception_handler(ValueError)
async def invalid(request,exc):return JSONResponse(status_code=404,content={'error':str(exc)})
@app.get('/api/demo/manifest')
def manifest():return s.DATA
@app.get('/api/buildings/{id}/nearest-shelter')
def shelter_route(id:str):return nearest_shelter(id)
@app.get('/api/entities/search')
def search(keyword:str='',type:str|None=None):return s.search(keyword,type)
@app.get('/api/subjects/{id}/assets')
def assets(id:str):return s.assets(id)
@app.get('/api/units/{id}/trace')
@app.get('/api/buildings/{id}/trace')
@app.get('/api/engineering/{id}')
@app.get('/api/entities/{id}/trace')
def trace(id:str):return s.trace(id)
class Query(BaseModel):
 question:str=Field(min_length=1,max_length=2000)
 context_id:str|None=None
 dataset_version:str|None=None
class RelationshipQuery(BaseModel):
 source_id:str=Field(min_length=1,max_length=100)
 target_id:str=Field(min_length=1,max_length=100)
 max_depth:int=Field(default=3,ge=1,le=6,strict=True)
 max_paths:int=Field(default=10,ge=1,le=20,strict=True)
 direction:Literal['both','outgoing']='both'
 relation_types:list[str]|None=Field(default=None,max_length=10)
@app.post('/api/relationships/query')
def relationships(q:RelationshipQuery):return query_relationships(**q.model_dump())
@app.post('/api/ai/query')
async def ai(q:Query):
 if q.dataset_version and q.dataset_version!=s.DATA['dataset_version']:return JSONResponse(status_code=409,content={'error':'数据版本已变化，请刷新页面。'})
 try:return await query(q.question,q.context_id)
 except AIError as e:return JSONResponse(status_code=502,content={'error':str(e)})
if (s.ROOT/'frontend/dist').exists():app.mount('/',StaticFiles(directory=s.ROOT/'frontend/dist',html=True),name='frontend')
