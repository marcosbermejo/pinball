// # pared · P columna · C vitrina (cristal: no esconde) · A/B placas
// V puerta de la cámara · D diamante · S entrada y salida
export const LEVELS = [
  {
    id: 1,
    name: 'La joyería',
    limit: 60,
    intro:
      'La cámara acorazada solo se abre si alguien pisa <b>las dos placas a la vez</b>. ' +
      'Y estás solo… de momento.',
    map: [
      '#######################',
      '########C.....C########',
      '########...D...########',
      '########.......########',
      '###########V###########',
      '#.....#.........#.....#',
      '#.....#..P...P..#.....#',
      ['#', '..A..', '.', '.........', '.', '..B..', '#'],
      '#.....#.........#.....#',
      '#C...C#..P...P..#C...C#',
      '#.....#.........#.....#',
      '###.#####.....#####.###',
      '#.....................#',
      '###########.###########',
      '###########S###########',
    ],
    zone(x, y) {
      if (y >= 1 && y <= 3) return 'carpet';
      if (y >= 5 && y <= 10 && (x <= 5 || x >= 17)) return 'wood';
      if ((y >= 5 && y <= 10 && x >= 7 && x <= 15) || (y === 11 && x >= 9 && x <= 13)) return 'marble';
      return 'stone';
    },
  },
];
