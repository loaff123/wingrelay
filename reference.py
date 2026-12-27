"""Exhaustive small-plot oracle. Run python3 reference.py from any directory."""
from itertools import combinations
import json
from math import inf
from pathlib import Path
from random import Random
import subprocess

SEED = 20261227
COUNT = 1600


def make(times, buffer, rows):
    return dict(zones=list("ABCDE"[:len(times)]), times=times, buffer=buffer,
                calls=[[f"Q{i+1}", *row] for i, row in enumerate(rows)])


def fixtures():
    # More walking wins on margin, then less walking wins when margins tie.
    for end in (7, 6):
        yield make([[0, 2], [5, 0]], 2, [(0, 4, 0, 1), (0, end, 1, 1), (10, 13, 1, 1)])
    # The two-hop trip exactly fits. No return trip exists.
    yield make([[0, 3, 20], [None, 0, 2], [None, None, 0]], 3,
               [(0, 2, 0, 2), (10, 14, 2, 2), (100, 110, 0, 1)])
    yield make([[0, None], [None, 0]], 0, [(0, 1, 0, 4), (1, 2, 1, 4)])
    yield make([[0]], 0, [(0, 3, 0, 2), (0, 3, 0, 2), (3, 6, 0, 4)])
    yield make([[0]], 0, [(i, i+1, 0, 1) for i in range(8)])
    yield make([[0]], 1, [(0, 5, 0, 1)])
    yield make([[0]], 3600, [(0, 1, 0, 1), (86399, 86400, 0, 1)])
    yield make([[0, 86400], [1, 0]], 0, [(0, 1, 0, 1), (86399, 86400, 1, 1)])


def random_cases():
    rng = Random(SEED)
    for _ in range(COUNT):
        n = rng.randint(1, 5)
        density = rng.choice([0, .35, .7, 1])
        times = [[0 if i == j else rng.randint(1, 15) if rng.random() < density else None
                  for j in range(n)] for i in range(n)]
        left = rng.choice([2, 3, 4, 5, 6, 7, 8, 8, 8, 8])
        rows, start = [], 0
        step = rng.choice([2, 8, 15, 30])
        while left:
            k = min(left, rng.choice([1, 1, 1, 1, 1, 2, 3, 4]))
            rows.append((start, start + rng.randint(1, 10), rng.randrange(n), k))
            left -= k
            start += rng.randint(0, step)
        yield make(times, rng.randint(0, 5), rows)


def transfers(job):
    """Repeated single-source edge relaxation, then expand calls into hand slots."""
    n = len(job['zones'])
    edges = [(i, j, w) for i, row in enumerate(job['times'])
             for j, w in enumerate(row) if w is not None]
    dist = []
    for src in range(n):
        d = [inf] * n
        d[src] = 0
        for _ in range(n-1):
            for i, j, w in edges:
                d[j] = min(d[j], d[i]+w)
        dist.append(d)
    hands = [(a, b, z) for _, a, b, z, k in job['calls'] for _ in range(k)]
    walk = [[dist[z][w] for _, _, w in hands] for _, _, z in hands]
    gap = [[a-b-walk[i][j] for j, (a, _, _) in enumerate(hands)]
           for i, (_, b, _) in enumerate(hands)]
    return gap, walk


def exhaustive(gap, walk, buffer):
    """Assign the next hand to each feasible track or start one new track.

    The order of first appearances names the tracks uniquely. Keeping only
    their tails is enough to extend a partition. No objective pruning.
    """
    tails = []
    best, leaves = (inf, 0, 0), 0

    def visit(i, slack, total):
        nonlocal best, leaves
        if i == len(gap):
            leaves += 1
            best = min(best, (len(tails), -slack, total))
            return
        for track, last in enumerate(tails):
            if gap[last][i] >= buffer:
                tails[track] = i
                visit(i+1, min(slack, gap[last][i]), total + walk[last][i])
                tails[track] = last
        tails.append(i)
        visit(i+1, slack, total)
        tails.pop()

    visit(0, inf, 0)
    return best, leaves


def check(condition, label):
    if not condition:
        raise ValueError(label)


def incompatible(ids, gap, limit):
    return all(max(gap[a][b], gap[b][a]) < limit for a, b in combinations(ids, 2))


def verify(result, gap, walk, buffer, best):
    n = len(gap)

    def indices(ids):
        return type(ids) is list and all(type(x) is int and 0 <= x < n for x in ids)

    tracks = result['tracks']
    check(type(tracks) is list and all(indices(t) and t for t in tracks), 'track shape')
    check(sorted(x for t in tracks for x in t) == list(range(n)), 'coverage')
    pairs = [(a, b) for t in tracks for a, b in zip(t, t[1:])]
    margin = min((gap[a][b] for a, b in pairs), default=inf)
    check(margin >= buffer, 'transfer')
    total = sum(walk[a][b] for a, b in pairs)
    check(type(result['crew']) is int and result['crew'] == len(tracks), 'crew')
    check(type(result['walk']) is int and result['walk'] == total, 'walk')
    check(result['slack'] is None if not pairs else
          type(result['slack']) is int and result['slack'] == margin, 'slack')
    check((len(tracks), -margin, total) == best, 'objective')

    for key, limit in [('block', buffer), ('tighter', margin+1)]:
        ids = result[key]
        check(indices(ids) and len(set(ids)) == len(ids), key)
        if limit == inf:
            check(ids == [], key)
            continue
        check(incompatible(ids, gap, limit), key)
        if key == 'block':
            check(len(ids) == len(tracks), key)
        else:
            check(len(ids) > len(tracks), key)
            # Any larger incompatible set has a subset of this next size.
            check(not any(incompatible(s, gap, limit)
                          for s in combinations(range(n), len(ids)+1)), key)

    # A dual lower bound equal to the actual walk certifies minimum cost.
    # Each row can end a track in any of the extra zero-cost columns.
    row, col = result['dual']['row'], result['dual']['col']
    check(len(row) == n and len(col) == n + len(tracks)
          and all(type(x) is int for x in row + col) and max(col) <= 0, 'dual shape')
    check(sum(row) + sum(col) == total, 'dual value')
    check(max(row) + max(col[n:]) <= 0, 'dual end')
    for a, r in enumerate(row):
        for b, c in enumerate(col[:n]):
            if gap[a][b] >= (margin if pairs else buffer):
                check(r + c <= walk[a][b], 'dual trip')


def mutation_tests(fixed):
    good = dict(crew=2, slack=4, walk=2, tracks=[[0, 2], [1]],
                block=[0, 1], tighter=[0, 1, 2],
                dual=dict(row=[2, 2, 2], col=[0, 0, 0, -2, -2]))
    tests = [
        (0, 'coverage', dict(tracks=[[0, 2], [0]])),
        (0, 'coverage', dict(tracks=[[0], [1]])),
        (0, 'track shape', dict(tracks=[[False, 2], [1]])),
        (0, 'transfer', dict(tracks=[[2, 0], [1]])),
        (0, 'crew', dict(crew=1)),
        (0, 'walk', dict(walk=1)),
        (0, 'slack', dict(slack=None)),
        (0, 'block', dict(block=[0, 2])),
        (0, 'block', dict(block=[0, 0])),
        (0, 'tighter', dict(tighter=[0, 1])),
        (0, 'tighter', dict(tighter=[0, 1, 1])),
        (0, 'objective', dict(crew=3, tracks=[[0], [1], [2]], slack=None, walk=0)),
        (0, 'objective', dict(tracks=[[0], [1, 2]], slack=3, walk=0)),
        (1, 'objective', {}),  # A feasible margin tie with excess walking.
        (0, 'dual shape', dict(dual=dict(row=[2, 2, 2], col=[1, -1, 0, -2, -2]))),
        (0, 'dual value', dict(dual=dict(row=[1, 2, 2], col=[0, 0, 0, -2, -2]))),
        (0, 'dual end', dict(dual=dict(row=[2, 3, 1], col=[0, 0, 0, -2, -2]))),
        (0, 'dual trip', dict(dual=dict(row=[3, 3, 2], col=[0, 0, 0, -3, -3]))),
    ]
    for i, reason, patch in tests:
        job = fixed[i]
        gap, walk = transfers(job)
        best, _ = exhaustive(gap, walk, job['buffer'])
        if i == 0:
            verify(good, gap, walk, job['buffer'], best)
        try:
            verify(good | patch, gap, walk, job['buffer'], best)
        except ValueError as error:
            if str(error) != reason:
                raise
        else:
            raise RuntimeError(f"Accepted damaged result {reason}: {patch}")
    return len(tests)


def main():
    fixed = list(fixtures())
    rejected = mutation_tests(fixed)
    jobs = fixed + list(random_cases())
    js = """
        import {solve} from './solve.mjs';
        import {readFileSync} from 'node:fs';
        const jobs = JSON.parse(readFileSync(0, 'utf8'));
        const results = jobs.map(job => solve(job));
        console.log(JSON.stringify(results, (key, value) => {
            if (typeof value === 'number' && !Number.isFinite(value))
                throw Error('nonfinite result ' + key);
            return value;
        }));
    """
    run = subprocess.run(['node', '--input-type=module', '-e', js],
                         cwd=Path(__file__).resolve().parent, check=True,
                         input=json.dumps(jobs), text=True, stdout=subprocess.PIPE)
    results = json.loads(run.stdout)
    check(len(results) == len(jobs), 'case count')
    partitions = with_transfers = 0
    for i, (job, result) in enumerate(zip(jobs, results)):
        gap, walk = transfers(job)
        best, count = exhaustive(gap, walk, job['buffer'])
        try:
            verify(result, gap, walk, job['buffer'], best)
            extra = result['extraTracks']
            check(len(extra) == len(result['tighter']), 'extra track count')
            if result['slack'] is not None:
                check(all(extra) and sorted(x for t in extra for x in t) == list(range(len(gap))), 'extra coverage')
                check(all(gap[a][b] > result['slack'] for t in extra for a, b in zip(t, t[1:])), 'extra transfer')
        except Exception as error:
            raise RuntimeError(f'Case {i}: {job}, got {result}, optimum {best}') from error
        partitions += count
        with_transfers += result['slack'] is not None
    print(json.dumps(dict(seed=SEED, random=COUNT, fixtures=len(fixed), passed=len(jobs),
                          maxHands=max(sum(c[-1] for c in j['calls']) for j in jobs),
                          feasiblePartitions=partitions, withTransfers=with_transfers,
                          mutationsRejected=rejected), indent=2))


if __name__ == '__main__':
    main()
