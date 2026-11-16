"""Synthetic pedestrian network, in the same metre coordinates as the scene.

These edges are explicit walkable connections, not inferred spatial/rights links.
Only the marked crossing at x=0 connects the two roadside pavements.
"""
import math


def generate_network(entities, relations):
    by_id = {e['id']: e for e in entities}
    nodes, edges, buildings, shelters = [], [], [], []

    def node(id, position, kind='junction', **metadata):
        nodes.append(dict(id=id, position=position, kind=kind, **metadata))
        return id

    def edge(a, b, kind='walkway'):
        positions = {n['id']: n['position'] for n in nodes}
        edges.append(dict(id=f'WALK-{len(edges)+1:03}', source=a, target=b,
                          kind=kind, bidirectional=True, accessible=True,
                          length_m=round(math.dist(positions[a], positions[b]), 6)))

    # Include doorway abscissae so entrance connectors meet an actual junction.
    xs = [-72, -54, -36, -18, -10.5, -7.5, 0, 18, 36, 54, 72, 81.5, 90]
    road = {}
    for z in [-7, 7, 38]:
        for i, x in enumerate(xs):
            road[x, z] = node(f'W-{z}-{i}', [x, 0.18, z])
            if i:
                edge(road[xs[i-1], z], road[x, z])
    edge(road[0, -7], road[0, 7], 'crossing')
    # Side lanes pass between the building footprints, never through a building.
    for x in [-72, -36, 0, 36, 90]:
        edge(road[x, 7], road[x, 38])
    for e in entities:
        if e['type'] != 'Building':
            continue
        x, _, z = e['geometry']['position']
        door_z = z + e['geometry']['size'][2]/2 + 0.75
        entry = node('ENTRY-'+e['id'], [x, 0.18, door_z],
                     'building_entrance', entity_id=e['id'])
        edge(entry, road[x, -7 if z < 0 else 38], 'building_access')
        buildings.append(dict(building_id=e['id'], entrance_node_id=entry))
    for e in entities:
        if e['type'] != 'DefenseEngineering':
            continue
        space_id = next(r['target'] for r in relations
                        if r['source'] == e['id'] and r['relation'] == 'occupiesSpace')
        space = by_id[space_id]
        x, y, z = space['geometry']['position']
        w, h, d = space['geometry']['size']
        entry_pos = [x+w/2-3, 0.18, z+d/2+2]
        inside_pos = [entry_pos[0], y-h/2+0.6, entry_pos[2]-9]
        entry = node('ENTRY-'+e['id'], entry_pos, 'engineering_entrance', entity_id=e['id'])
        mid = node('STAIR-'+e['id'], [(a+b)/2 for a, b in zip(entry_pos, inside_pos)], 'stair')
        inside = node('ARRIVAL-'+e['id'], inside_pos, 'protected_area', entity_id=e['id'])
        edge(road[entry_pos[0], -7 if z < 0 else 38], entry, 'engineering_access')
        edge(entry, mid, 'stairs')
        edge(mid, inside, 'stairs')
        shelters.append(dict(engineering_id=e['id'], space_id=space_id,
                             entrance_node_id=entry, arrival_node_id=inside))
    return dict(version='demo-walk-v1', synthetic=True, coordinate_unit='metre',
                distance_metric='shortest_walk_to_engineering_entrance',
                nodes=nodes, edges=edges, buildings=buildings, shelters=shelters)
