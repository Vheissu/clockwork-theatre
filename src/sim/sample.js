// The labelled, prebuilt sample. It needs no credentials and no network.

export const SAMPLE_CUE = 'Ring the bell twice, then raise the paper moon. Use one marble.';

export const SAMPLE_LAYOUT = {
  notes:
    'A long ramp drops the marble onto the see-saw above the bell, whose mallet rings it from the top. The marble rolls off that arm onto the see-saw below the bell, whose mallet rings it from underneath, then on into the catch cup, which pulls the moon up.',
  parts: [
    { id: 'ramp-a', type: 'ramp', x: -5.0, y: 4.25, run: 6.4, drop: 0.95, dir: 'right' },
    { id: 'striker-above', type: 'striker', slot: 'above' },
    { id: 'striker-below', type: 'striker', slot: 'below' },
    { id: 'linkage', type: 'linkage' },
  ],
  marble: { on: 'ramp-a' },
};
