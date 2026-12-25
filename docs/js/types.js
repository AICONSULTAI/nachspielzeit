// Die neun Feindpanzer (siehe notizen/SPEC.md). Geschwindigkeiten in Kacheln je Sekunde, Zeiten in Sekunden.
export const SHELL_SPEED = 4.6, ROCKET_SPEED = 9.2, PLAYER_SPEED = 2.35;

// Besondere Raketen für die Spieler: die Waffen von Türkis und Grün, sobald ein Einsatz ab `after` geschafft ist.
// shots: so viele liegen in der Kiste
export const ROCKETS = {
  rakete: { after: 5, shots: 3, bounces: 0 },
  prall: { after: 12, shots: 2, bounces: 2 },
};
export const ROCKET_KINDS = Object.keys(ROCKETS);

// shells/bounces/mines: wie viele gleichzeitig · cd: Pause zwischen zwei Schüssen · first: Einsatz des ersten Auftritts
// aimRate: Turm rad/s · err: wie weit er danebenzielt · every: wie oft er neu anvisiert · lead: Vorhalt 0..1
// solve: rechnet Abpraller aus · dodge: weicht so wahrscheinlich aus · chase: sucht (+) oder meidet (−) die Spieler
export const ENEMY = {
  braun: { char: 'B', first: 1, speed: 0, turn: 0, shells: 1, rocket: false, bounces: 1, mines: 0, cd: [2.2, 4.2], aimRate: 0.9, err: 1.1, every: [0.8, 2], lead: 0, solve: false, dodge: 0, chase: 0 },
  grau: { char: 'A', first: 2, speed: 1.45, turn: 4, shells: 1, rocket: false, bounces: 1, mines: 0, cd: [1.6, 3], aimRate: 2, err: 0.45, every: [0.5, 1.3], lead: 0, solve: false, dodge: 0.45, chase: 0.1 },
  tuerkis: { char: 'T', first: 5, speed: 1.2, turn: 4, shells: 1, rocket: true, bounces: 0, mines: 0, cd: [1.8, 3], aimRate: 2.4, err: 0.14, every: [0.4, 1], lead: 0.25, solve: false, dodge: 0.6, chase: -0.35 },
  gelb: { char: 'Y', first: 8, speed: 2.3, turn: 7, shells: 1, rocket: false, bounces: 1, mines: 4, cd: [2, 3.4], aimRate: 2.2, err: 0.5, every: [0.5, 1.2], lead: 0, solve: false, dodge: 0.4, chase: 0.15, mineEvery: [1.8, 3.8] },
  rosa: { char: 'P', first: 10, speed: 1.45, turn: 5, shells: 3, rocket: false, bounces: 1, mines: 0, cd: [0.35, 0.7], aimRate: 3, err: 0.2, every: [0.3, 0.8], lead: 0.3, solve: false, dodge: 0.45, chase: 0.6 },
  gruen: { char: 'G', first: 12, speed: 0, turn: 0, shells: 2, rocket: true, bounces: 2, mines: 0, cd: [0.9, 1.6], aimRate: 3.4, err: 0.03, every: [0.6, 1.2], lead: 0.2, solve: true, dodge: 0, chase: 0 },
  violett: { char: 'V', first: 15, speed: 2.6, turn: 7, shells: 5, rocket: false, bounces: 1, mines: 2, cd: [0.3, 0.6], aimRate: 4, err: 0.16, every: [0.25, 0.6], lead: 0.6, solve: true, dodge: 0.8, chase: 0.7, mineEvery: [6, 12] },
  weiss: { char: 'W', first: 20, speed: 1.45, turn: 5, shells: 5, rocket: false, bounces: 1, mines: 2, cd: [0.4, 0.9], aimRate: 3.4, err: 0.16, every: [0.3, 0.8], lead: 0.4, solve: true, dodge: 0.6, chase: 0.4, mineEvery: [6, 12] },
  schwarz: { char: 'K', first: 50, speed: 3, turn: 9, shells: 3, rocket: true, bounces: 0, mines: 2, cd: [0.5, 1], aimRate: 4.6, err: 0.1, every: [0.2, 0.5], lead: 0.8, solve: false, dodge: 0.95, chase: 0.8, mineEvery: [5, 10] },
};
export const ENEMY_TYPES = Object.keys(ENEMY);
export const TYPE_OF = Object.fromEntries(ENEMY_TYPES.map((t) => [ENEMY[t].char, t]));
