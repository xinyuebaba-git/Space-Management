"""Deterministic shortest walking paths. No LLM or straight-line fallback."""
import heapq
import math
from . import service as s


def adjacency(network):
    nodes = {n['id']: n for n in network['nodes']}
    if len(nodes) != len(network['nodes']):
        raise ValueError('模拟路网节点编号重复')
    graph = {id: [] for id in nodes}
    for e in network['edges']:
        if e['source'] not in nodes or e['target'] not in nodes:
            raise ValueError('模拟路网连接引用不存在的节点')
        length = e['length_m']
        if not math.isfinite(length) or length <= 0:
            raise ValueError('模拟路网距离无效')
        geometric = math.dist(nodes[e['source']]['position'], nodes[e['target']]['position'])
        if abs(geometric-length) > 0.00001:
            raise ValueError('模拟路网距离与路线几何不一致')
        if not e.get('accessible', False):
            continue
        graph[e['source']].append((e['target'], length, e))
        if e.get('bidirectional', False):
            graph[e['target']].append((e['source'], length, e))
    return nodes, graph


def shortest_paths(graph, start):
    distances, previous, heap = {start: 0.0}, {}, [(0.0, start)]
    while heap:
        distance, current = heapq.heappop(heap)
        if distance != distances[current]:
            continue
        for target, length, edge in graph[current]:
            candidate = distance+length
            if candidate < distances.get(target, math.inf):
                distances[target] = candidate
                previous[target] = (current, edge)
                heapq.heappush(heap, (candidate, target))
    return distances, previous


def reconstruct(start, end, previous, nodes):
    current, ids, segments = end, [end], []
    while current != start:
        parent, edge = previous[current]
        segments.append(dict(edge_id=edge['id'], source=parent, target=current,
                             kind=edge['kind'], length_m=edge['length_m'],
                             points=[nodes[parent]['position'], nodes[current]['position']]))
        ids.append(parent)
        current = parent
    return dict(node_ids=ids[::-1], points=[nodes[id]['position'] for id in ids[::-1]],
                segments=segments[::-1])


def nearest_shelter(building_id, network=None):
    building = s.get(building_id)
    if building['type'] != 'Building':
        raise ValueError('请先选择一栋建筑')
    network = network if network is not None else s.DATA['walking_network']
    nodes, graph = adjacency(network)
    binding = next((b for b in network['buildings'] if b['building_id'] == building_id), None)
    if not binding or binding['entrance_node_id'] not in nodes:
        raise ValueError('该建筑尚未配置模拟出入口')
    start = binding['entrance_node_id']
    distances, previous = shortest_paths(graph, start)
    candidates = []
    paths = {}
    for shelter in network['shelters']:
        engineering_id = shelter['engineering_id']
        engineering = s.get(engineering_id)
        if engineering['type'] != 'DefenseEngineering' or shelter['space_id'] not in s.linked(engineering_id, 'occupiesSpace'):
            raise ValueError('避难候选与防护工程空间关联不一致')
        entry, arrival = shelter['entrance_node_id'], shelter['arrival_node_id']
        if entry not in nodes or arrival not in nodes:
            raise ValueError('防护工程尚未配置完整模拟出入口')
        # Rank to the ground-level engineering entrance, as agreed. Append the
        # independently computed internal stair leg for the displayed 3D route.
        inner_distances, inner_previous = shortest_paths(graph, entry)
        reachable = entry in distances and arrival in inner_distances
        item = dict(**shelter, name=engineering['name'], space_name=s.get(shelter['space_id'])['name'],
                    reachable=reachable, distance_m=round(distances[entry], 2) if reachable else None,
                    underground_distance_m=round(inner_distances[arrival], 2) if reachable else None,
                    entrance_position=nodes[entry]['position'], arrival_position=nodes[arrival]['position'])
        if reachable:
            surface = reconstruct(start, entry, previous, nodes)
            inner = reconstruct(entry, arrival, inner_previous, nodes)
            paths[engineering_id] = dict(node_ids=surface['node_ids']+inner['node_ids'][1:],
                points=surface['points']+inner['points'][1:], segments=surface['segments']+inner['segments'],
                distance_m=round(distances[entry]+inner_distances[arrival], 2))
        candidates.append(item)
    candidates.sort(key=lambda c: (not c['reachable'], distances.get(c['entrance_node_id'], math.inf), c['engineering_id']))
    available = [c for c in candidates if c['reachable']]
    chosen = available[0] if available else None
    ties = [c['engineering_id'] for c in available
            if abs(distances[c['entrance_node_id']]-distances[chosen['entrance_node_id']]) < 0.00001] if chosen else []
    notices = ['路网、入口及路线均为模拟；仅按到工程入口的最短步行距离排序，未核定容量或实际可用性。']
    if len(ties) > 1:
        notices.append('存在等距候选，按工程编号稳定选择一个展示。')
    findings = []
    if chosen:
        target_ids = {chosen['engineering_id'], chosen['space_id'],
                      *s.linked(chosen['engineering_id'], 'hasFacility')}
        findings = [dict(f, entity_name=s.get(f['entity_id'])['name']) for f in s.trace(chosen['engineering_id'])['findings']
                    if f['entity_id'] in target_ids]
    return dict(status='ok' if chosen else 'no_reachable_shelter', building_id=building_id,
                building_name=building['name'], start_position=nodes[start]['position'],
                selected=chosen, candidates=candidates, equal_nearest_ids=ties,
                route=paths[chosen['engineering_id']] if chosen else None,
                findings=findings, notices=notices, distance_basis='建筑入口至防护工程地面入口的最短路网步行距离',
                dataset_version=s.DATA['dataset_version'], network_version=network['version'], synthetic=True)
