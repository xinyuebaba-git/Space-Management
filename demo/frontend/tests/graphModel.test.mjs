import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleGraph,layoutGraph} from '../src/graphModel.ts';
const nodes=['a','b','c','d','z'].map(id=>({id,name:id,type:'Building'}));
const edges=[['a','b'],['a','c'],['b','d'],['c','d'],['d','a']].map(([source,target],i)=>({id:String(i),source,target,relation:'locatedIn'}));
test('initial one-hop neighborhood and root collapse',()=>{
 assert.deepEqual(visibleGraph('a',new Set(),nodes,edges).nodes.map(n=>n.id),['a']);
 assert.deepEqual(visibleGraph('b',new Set(['b']),nodes,edges).nodes.map(n=>n.id),['a','b','d']);
});
test('collapse removes only unreachable branches, preserving alternate connections and cycles',()=>{
 const tree=edges.filter(e=>e.id!=='4');
 assert.deepEqual(visibleGraph('a',new Set(['a','b']),nodes,tree).nodes.map(n=>n.id),['a','b','c','d']);
 assert.deepEqual(visibleGraph('a',new Set(['a']),nodes,tree).nodes.map(n=>n.id),['a','b','c']);
 assert.deepEqual(visibleGraph('a',new Set(['a','c']),nodes,tree).nodes.map(n=>n.id),['a','b','c','d']);
 assert.equal(visibleGraph('a',new Set(['a','b','c','d']),nodes,edges).nodes.length,4);
});
test('layout keeps node cards and edge labels apart for a complete expanded dataset',async()=>{
 const {readFileSync}=await import('node:fs');
 const data=JSON.parse(readFileSync(new URL('../../data/demo-source.json',import.meta.url)));
 const graph=visibleGraph('DEMO-E01',new Set(data.entities.map(e=>e.id)),data.entities,data.relations);
 const labels={hasRight:'权利归属',locatedIn:'位于',hasUnderground:'关联地下空间',occupiesSpace:'占用空间',managedBy:'管理单位',usedBy:'使用单位',hasFacility:'设施',recordsFor:'记录对象',affiliatedWith:'任职关联',connectedTo:'连通'};
 const a=await layoutGraph(graph.nodes,graph.edges,'DEMO-E01',labels);
 const b=await layoutGraph(graph.nodes,graph.edges,'DEMO-E01',labels);
 assert.deepEqual(a,b);
 const rectangles=graph.nodes.map(n=>{const p=a.positions[n.id];return {id:n.id,x:p.x-105,y:p.y-53,w:210,h:106}});
 const overlap=(a,b)=>a.x<b.x+b.w-.01&&a.x+a.w>b.x+.01&&a.y<b.y+b.h-.01&&a.y+a.h>b.y+.01;
 for(let i=0;i<rectangles.length;i++)for(let j=i+1;j<rectangles.length;j++)assert.ok(!overlap(rectangles[i],rectangles[j]),`cards overlap: ${rectangles[i].id}/${rectangles[j].id}`);
 const edgeLabels=Object.entries(a.routes).map(([id,r])=>({id,x:r.label.x,y:r.label.y,w:r.labelWidth,h:24}));
 for(const label of edgeLabels)for(const node of rectangles)assert.ok(!overlap(label,node),`edge label overlaps card: ${label.id}/${node.id}`);
 for(let i=0;i<edgeLabels.length;i++)for(let j=i+1;j<edgeLabels.length;j++)assert.ok(!overlap(edgeLabels[i],edgeLabels[j]),`edge labels overlap: ${edgeLabels[i].id}/${edgeLabels[j].id}`);
 for(const edge of graph.edges){
  const points=a.routes[edge.id].points;
  const inside=(p,id)=>{const n=a.positions[id];return Math.abs(p.x-n.x)<=105.01&&Math.abs(p.y-n.y)<=53.01};
  assert.ok(inside(points[0],edge.source),'semantic source must retain arrow direction');
  assert.ok(inside(points.at(-1),edge.target),'semantic target must retain arrow direction');
 }
 assert.ok(Object.values(a.positions).every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
 assert.equal(Object.keys(a.routes).length,graph.edges.length);
 assert.deepEqual((await layoutGraph([],[],'missing')).positions,{});
});
