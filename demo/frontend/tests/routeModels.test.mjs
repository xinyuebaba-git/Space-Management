import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { drawRoute, disposeGroup, walkingSurface } from '../src/routeModels.ts';
import { undergroundSpace } from '../src/sceneModels.ts';
const data = JSON.parse(readFileSync(new URL('../../data/demo-source.json', import.meta.url)));

test('route stays above transparent scene in render ordering, retaining world coordinates', () => {
  const group = new T.Group();
  const start = [1, .18, 10], entrance = [21, .18, 10], arrival = [21, -7.9, 1];
  drawRoute(group, {start_position:start, selected:{entrance_position:entrance,arrival_position:arrival},route:{segments:[{kind:'walkway',points:[start,entrance]},{kind:'stairs',points:[entrance,arrival]}]}});
  let geometryDisposals=0, materialDisposals=0;
  group.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    assert.equal(o.material.transparent,true,'opaque route would render before translucent ground/buildings');
    assert.equal(o.material.depthTest,false);
    assert.equal(o.material.depthWrite,false);
    assert.ok(o.renderOrder >= 20);
    o.geometry.addEventListener('dispose',()=>geometryDisposals++);
    o.material.addEventListener('dispose',()=>materialDisposals++);
  });
  const markers=group.children.filter(o=>o.geometry instanceof T.SphereGeometry);
  assert.deepEqual(markers.map(m=>m.position.toArray()),[start,entrance,arrival]);
  const tubes=group.children.filter(o=>o.geometry instanceof T.TubeGeometry);
  assert.deepEqual(tubes[0].geometry.parameters.path.v1.toArray(),start);
  assert.deepEqual(tubes[1].geometry.parameters.path.v2.toArray(),arrival);
  assert.notEqual(tubes[0].material.color.getHex(),tubes[1].material.color.getHex());
  const count=group.children.length;
  disposeGroup(group);
  assert.equal(group.children.length,0);
  assert.equal(geometryDisposals,count);
  assert.equal(materialDisposals,count);
});

test('engineered stairs meet network entry and arrival without vertical explosion',()=>{
  const network=data.walking_network;
  for(const shelter of network.shelters){
    const entity=data.entities.find(e=>e.id===shelter.space_id);
    const ground=network.nodes.find(n=>n.id===shelter.entrance_node_id).position;
    const inside=network.nodes.find(n=>n.id===shelter.arrival_node_id).position;
    const model=undergroundSpace(entity,{ground,inside});
    assert.deepEqual(model.root.position.toArray(),entity.geometry.position);
    model.root.updateMatrixWorld();
    // Stair tread centres sit 0.45m below the path for the visible walking surface.
    const treadAt=p=>model.root.children.some(o=>o instanceof T.Mesh && o.geometry instanceof T.BoxGeometry && o.geometry.parameters.width===2.8 && o.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(...p).add(new T.Vector3(0,-.45,0)))<1e-6);
    assert.ok(treadAt(ground));assert.ok(treadAt(inside));
    disposeGroup(model.root);
  }
});

test('walking surface includes only available ground edges, not stair shortcuts',()=>{
  const network=structuredClone(data.walking_network);
  network.edges[0].accessible=false;
  const surface=walkingSurface(network);
  assert.equal(surface.children.length,network.edges.filter(e=>e.accessible&&e.kind!=='stairs').length);
  assert.ok(surface.children.every(o=>o.position.y===-.1));
  disposeGroup(surface);
});
