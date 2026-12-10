// Selectable ground constants (relative permittivity er, conductivity sg in S/m).
// Typical order-of-magnitude values in the spirit of ITU-R P.527 tables; 'average' is the
// legacy value. They apply to land reflections and to the flat-ground reference alike, so the
// reported terrain gain isolates the effect of the relief.
export const GROUNDS = {
  average: { er: 13, sg: 0.005, label: 'Average ground' },
  wet: { er: 30, sg: 0.01, label: 'Wet / good ground' },
  rock: { er: 7, sg: 0.001, label: 'Rock / poor ground' },
  sand: { er: 3, sg: 0.0001, label: 'Dry sand / very poor' },
};
export const landOf = (key) => GROUNDS[key] || GROUNDS.average;
