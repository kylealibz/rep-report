export const lifts = ['Squat', 'Bench', 'Deadlift'];
export const key = 'rep-report-meet-v1';

export function demo() {
  const roster = [
    ['Maya Reyes', 75.2, 210, 117.5, 232.5, 1],
    ['Talia Bennett', 74.8, 205, 115, 235, 2],
    ['Isabel Cruz', 75.1, 197.5, 115, 230, 3],
    ['Nia Campbell', 75.3, 200, 107.5, 227.5, 4],
    ['Sofia Grant', 73.4, 195, 105, 225, 5],
    ['Amara Flores', 72.9, 190, 100, 220, 6],
  ];
  return {
    name: 'Caribbean Strength Open', venue: 'Belize City • Platform 1', demo: true,
    position: 8, flight: 'A', deadline: null, last: null, movement: {},
    athletes: roster.map(([name, body, squat, bench, deadlift, lot]) => ({
      id: String(lot), name, body, lot, division: 'Open', weightClass: '76 kg', flight: 'A',
      attempts: [squat, bench, deadlift].map((weight, lift) => [
        { weight: weight - 7.5, result: 'good' },
        { weight, result: 'good' },
        { weight: weight + (lot === 3 && lift === 2 ? 22.5 : 10), result: lift === 2 ? null : 'good' },
      ]),
    })),
  };
}

export function currentRound(meet) {
  return { lift: Math.floor(meet.position / 3), round: meet.position % 3 };
}

export function queue(meet) {
  if (meet.position >= 9) return [];
  const { lift, round } = currentRound(meet);
  return meet.athletes.filter(a => a.flight === meet.flight && !a.attempts[lift][round].result)
    .sort((a, b) => (a.attempts[lift][round].weight ?? Infinity) - (b.attempts[lift][round].weight ?? Infinity) || a.lot - b.lot);
}

export function advance(meet) {
  while (meet.position < 9 && !queue(meet).length && meet.athletes.some(a => a.flight === meet.flight)) meet.position++;
}

export function standings(meet, group) {
  const scores = meet.athletes.filter(a => !group || divisionOf(a) === group).map(a => {
    const best = a.attempts.map(series => Math.max(0, ...series.filter(x => x.result === 'good').map(x => x.weight)));
    const subtotal = best.reduce((sum, weight) => sum + weight, 0);
    return { ...a, best, subtotal, total: best.every(Boolean) ? subtotal : null };
  }).sort((a,b) => Number(b.total !== null) - Number(a.total !== null) || b.subtotal - a.subtotal || a.body - b.body || a.lot - b.lot);
  const ranks = new Map();
  return scores.map(a => {
    const division = divisionOf(a);
    const rank = (ranks.get(division) ?? 0) + 1;
    ranks.set(division, rank);
    return { ...a, rank: a.total === null ? null : rank };
  });
}

export const divisionOf = a => a.division + ' / ' + a.weightClass;

export function record(meet, id, weight, lights) {
  const athlete = queue(meet)[0];
  if (athlete?.id !== id || id == null || !Number.isFinite(weight) || weight <= 0 || lights.length !== 3 || !lights.every(v => v === 'good' || v === 'bad')) return false;
  const before = new Map(standings(meet).map(a => [a.id, a.rank]));
  const { lift, round } = currentRound(meet);
  const result = lights.filter(v => v === 'good').length >= 2 ? 'good' : 'bad';
  athlete.attempts[lift][round] = { weight, result, lights };
  meet.last = { athleteId: athlete.id, name: athlete.name, weight, lift, round, result, lights };
  meet.deadline = null;
  meet.movement = {};
  for (const a of standings(meet)) {
    if (before.get(a.id) && a.rank && before.get(a.id) !== a.rank) meet.movement[a.id] = before.get(a.id) - a.rank;
  }
  advance(meet);
  return true;
}


