// Starter demo song so the app showcases chord diagrams, barre frets, tabs, and history right on first launch.

export const SEED_SONGS = [
  {
    id: 'seed-porch-light',
    title: 'Porch Light (Tab Demo)',
    key: 'E',
    capo: 0,
    updatedAt: Date.now() - 1000 * 60 * 60 * 5,
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 5,
    body: `{comment: Slow sway · Strum: D  D-U  U-D-U · Let ring}

[Intro]
{start_of_tab: Intro Lick}
e|--------0---------0---------0-----|
B|----0-----0---0-----0---0-----0---|
G|--1---1-----4---4-----6---6-------|
D|--2---------4---------6-----------|
A|----------------------------------|
E|--0---------2---------4-----------|
{end_of_tab}

[Verse]
[E]Leave the yellow [C#m]porch light on
[F#m]Half the night is [B7]already gone
[G#m]If the rain comes [C#m]down too hard
[F#m]Meet me by the [B7]rusted car

[Chorus]
{comment: Build dynamics · open up strumming}
[E]Hold steady [G#m]through the [G]static
[F#m]Every crack still [B7]lets the light in
[E]Hold steady [C#m]don't look back
[F#m]We'll mend what's [B7]broken on the track`,
    history: [
      {
        id: 'hist-porch-1',
        ts: Date.now() - 1000 * 60 * 60 * 5,
        note: 'Added intro fingerpicking tab',
        body: `{comment: Slow sway · Strum: D  D-U  U-D-U · Let ring}

[Intro]
{start_of_tab: Intro Lick}
e|--------0---------0---------0-----|
B|----0-----0---0-----0---0-----0---|
G|--1---1-----4---4-----6---6-------|
D|--2---------4---------6-----------|
A|----------------------------------|
E|--0---------2---------4-----------|
{end_of_tab}

[Verse]
[E]Leave the yellow [C#m]porch light on
[F#m]Half the night is [B7]already gone
[G#m]If the rain comes [C#m]down too hard
[F#m]Meet me by the [B7]rusted car

[Chorus]
{comment: Build dynamics · open up strumming}
[E]Hold steady [G#m]through the [G]static
[F#m]Every crack still [B7]lets the light in
[E]Hold steady [C#m]don't look back
[F#m]We'll mend what's [B7]broken on the track`,
      },
    ],
  },
];
