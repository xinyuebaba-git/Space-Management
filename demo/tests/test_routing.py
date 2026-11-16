"""Shortest walking route, scene coordinates, and read-only API contract."""
import copy
import math
import sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'backend'))
from app import service as s
from app.main import app
from app.routing import nearest_shelter, adjacency, shortest_paths

client = TestClient(app)

@pytest.mark.parametrize('building,target,distance', [
    ('DEMO-B01', 'DEMO-P01', 54.25),
    ('DEMO-B02', 'DEMO-P01', 18.25),
    ('DEMO-B03', 'DEMO-P01', 39.25),
    ('DEMO-B04', 'DEMO-P01', 75.25),
    ('DEMO-B05', 'DEMO-P02', 51.75),
    ('DEMO-B06', 'DEMO-P02', 15.75),
    ('DEMO-B07', 'DEMO-P02', 30.75),
    ('DEMO-B08', 'DEMO-P03', 35.75),
])
def test_all_buildings_choose_nearest(building, target, distance):
    r = nearest_shelter(building)
    assert r['status'] == 'ok' and r['synthetic']
    assert len(r['candidates']) == 3
    assert r['selected']['engineering_id'] == target
    assert r['selected']['distance_m'] == distance
    assert distance == min(c['distance_m'] for c in r['candidates'])
    assert r['route']['points'][0] == r['start_position']
    assert r['route']['points'][-1] == r['selected']['arrival_position']
    assert r['route']['points'][-1][1] < 0
    assert len(r['route']['node_ids']) == len(set(r['route']['node_ids']))
    assert r['route']['distance_m'] == pytest.approx(distance+r['selected']['underground_distance_m'], abs=.01)
    assert round(sum(math.dist(*seg['points']) for seg in r['route']['segments']), 2) == r['route']['distance_m']


def test_shortest_paths_minimize_weight_not_edge_count_and_support_direction():
    edge = {'id': 'test'}
    graph = {'a': [('b', 10, edge), ('c', 2, edge)], 'c': [('b', 2, edge)], 'b': []}
    distances, previous = shortest_paths(graph, 'a')
    assert distances['b'] == 4 and previous['b'][0] == 'c'
    assert shortest_paths(graph, 'b')[0] == {'b': 0}


def test_fixture_distances_match_independent_floyd_warshall():
    network = s.DATA['walking_network']
    nodes, graph = adjacency(network)
    ids = list(nodes)
    d = {(a, b): (0 if a == b else math.inf) for a in ids for b in ids}
    for a, edges in graph.items():
        for b, cost, _ in edges:
            d[a, b] = min(d[a, b], cost)
    for via in ids:
        for a in ids:
            for b in ids:
                d[a, b] = min(d[a, b], d[a, via]+d[via, b])
    for binding in network['buildings']:
        result = nearest_shelter(binding['building_id'])
        for candidate in result['candidates']:
            assert candidate['distance_m'] == round(d[binding['entrance_node_id'], candidate['entrance_node_id']], 2)


def test_no_straight_line_fallback_when_start_disconnected():
    network = copy.deepcopy(s.DATA['walking_network'])
    start = network['buildings'][0]['entrance_node_id']
    for edge in network['edges']:
        if start in [edge['source'], edge['target']]:
            edge['accessible'] = False
    r = nearest_shelter('DEMO-B01', network)
    assert r['status'] == 'no_reachable_shelter'
    assert r['selected'] is None and r['route'] is None
    assert all(not c['reachable'] and c['distance_m'] is None for c in r['candidates'])


def test_blocked_stair_excludes_candidate():
    network = copy.deepcopy(s.DATA['walking_network'])
    arrival = network['shelters'][0]['arrival_node_id']
    for edge in network['edges']:
        if arrival in [edge['source'], edge['target']]:
            edge['accessible'] = False
    r = nearest_shelter('DEMO-B01', network)
    assert r['selected']['engineering_id'] == 'DEMO-P02'
    assert r['candidates'][-1]['engineering_id'] == 'DEMO-P01'
    assert not r['candidates'][-1]['reachable']


def test_road_crossing_is_required_for_opposite_side():
    network = copy.deepcopy(s.DATA['walking_network'])
    for edge in network['edges']:
        if edge['kind'] == 'crossing':
            edge['accessible'] = False
    r = nearest_shelter('DEMO-B07', network)
    p01 = next(c for c in r['candidates'] if c['engineering_id'] == 'DEMO-P01')
    assert not p01['reachable']
    assert all(seg['kind'] != 'crossing' for seg in r['route']['segments'])


def test_horizontal_walkways_avoid_building_footprints():
    nodes, _ = adjacency(s.DATA['walking_network'])
    buildings = [e for e in s.ENT.values() if e['type'] == 'Building']
    for edge in s.DATA['walking_network']['edges']:
        if edge['kind'] == 'stairs':
            continue
        a, b = nodes[edge['source']]['position'], nodes[edge['target']]['position']
        for i in range(21):
            x, _, z = [aa+(bb-aa)*i/20 for aa, bb in zip(a, b)]
            for building in buildings:
                cx, _, cz = building['geometry']['position']
                w, _, d = building['geometry']['size']
                assert not (abs(x-cx) < w/2 and abs(z-cz) < d/2), (edge['id'], building['id'])


def test_invalid_network_is_not_silently_used():
    network = copy.deepcopy(s.DATA['walking_network'])
    network['edges'][0]['length_m'] = -1
    with pytest.raises(ValueError, match='距离无效'):
        nearest_shelter('DEMO-B01', network)
    network['edges'][0]['length_m'] = 999
    with pytest.raises(ValueError, match='几何不一致'):
        nearest_shelter('DEMO-B01', network)


def test_route_api_input_and_readonly_contract():
    result = client.get('/api/buildings/DEMO-B08/nearest-shelter')
    assert result.status_code == 200
    assert result.json()['selected']['engineering_id'] == 'DEMO-P03'
    assert client.get('/api/buildings/DEMO-NONE/nearest-shelter').status_code == 404
    assert client.get('/api/buildings/DEMO-E01/nearest-shelter').status_code == 404
    assert client.post('/api/buildings/DEMO-B01/nearest-shelter').status_code == 405


def test_target_findings_do_not_leak_from_connected_other_engineering():
    r = nearest_shelter('DEMO-B06')
    assert r['selected']['engineering_id'] == 'DEMO-P02'
    assert any(f['entity_id'] == 'DEMO-F04' for f in r['findings'])
    assert not any(f['entity_id'] == 'DEMO-F02' for f in r['findings'])
    assert all(f['entity_name'] == s.get(f['entity_id'])['name'] for f in r['findings'])
